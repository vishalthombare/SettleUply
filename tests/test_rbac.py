from datetime import timedelta
import pytest
import re
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.api.rbac import route_access
from app.core.security import access_token, token_hash
from app.db.base import utcnow
from app.db.session import get_db
from app.models import User, UserSession
from app.models.enums import Role


@pytest.mark.parametrize('role', [Role.ADMIN, Role.USER])
async def test_every_opposite_role_route_is_forbidden(db, role):
    user = await db.get(User, 1)
    user.role = role
    session = UserSession(user_id=1, refresh_token_hash=token_hash('rbac'), expires_at=utcnow() + timedelta(days=1))
    db.add(session)
    await db.commit()
    async def override():
        yield db
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            headers = {'Authorization': 'Bearer ' + access_token(1, session.id)}
            checked = 0
            for template, operations in app.openapi()['paths'].items():
                if not template.startswith('/api/v1/'):
                    continue
                for method in operations:
                    method = method.upper()
                    required = route_access(method, template)
                    if required not in (Role.USER, Role.ADMIN) or required == role:
                        continue
                    path = re.sub(r'\{[^}]+\}', '1', template)
                    response = await client.request(method, path, headers=headers)
                    assert response.status_code == 403, (method, path, response.text)
                    checked += 1
            assert checked >= 5
            assert (await client.get('/api/v1/users/me', headers=headers)).status_code == 200
            allowed = '/api/v1/admin' if role == Role.ADMIN else '/api/v1/dashboard'
            assert (await client.get(allowed, headers=headers)).status_code == 200
            assert (await client.get(allowed)).status_code == 401
            # Role changes take effect immediately, even with the same token.
            user.role = Role.USER if role == Role.ADMIN else Role.ADMIN
            await db.commit()
            assert (await client.get(allowed, headers=headers)).status_code == 403
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_new_routes_default_to_personal_access():
    assert route_access('POST', '/api/v1/new-feature') == Role.USER
    assert route_access('POST', '/api/v1/auth/new-feature') == Role.USER
    assert route_access('GET', '/api/v1/public/new-feature') == Role.USER
    assert route_access('GET', '/api/v1/admin/new-feature') == Role.ADMIN
