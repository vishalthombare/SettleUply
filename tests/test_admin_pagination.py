import httpx
import pytest
from datetime import timedelta
from app.core.security import access_token, token_hash
from app.db.base import utcnow
from app.db.session import get_db
from app.main import app
from app.models import User, UserSession
from app.models.enums import UserStatus, Role


@pytest.mark.parametrize('path', ['/api/v1/admin/users', '/api/v1/admin/users/pending'])
async def test_admin_pages_default_to_five_and_filter_before_paging(db, path):
    for index in range(7):
        db.add(User(name=f'Pending {index}', email=f'pending{index}@example.com',
                    password_hash='unused', status=UserStatus.PENDING_APPROVAL))
    await db.commit()

    async def override_db():
        yield db

    admin = await db.get(User, 1)
    admin.role = Role.ADMIN
    session = UserSession(user_id=1, refresh_token_hash=token_hash('admin-pagination'), expires_at=utcnow() + timedelta(days=1))
    db.add(session)
    await db.commit()
    headers = {'Authorization': 'Bearer ' + access_token(1, session.id)}

    app.dependency_overrides[get_db] = override_db
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test', headers=headers) as client:
            params = {'search': 'Pending'} if path.endswith('/users') else {}
            first = await client.get(path, params=params)
            second = await client.get(path, params={**params, 'page': 2})
            assert first.status_code == second.status_code == 200
            first, second = first.json()['data'], second.json()['data']
            assert first['page_size'] == second['page_size'] == 5
            assert first['total'] == second['total'] == 7
            assert first['total_pages'] == second['total_pages'] == 2
            assert len(first['items']) == 5
            assert len(second['items']) == 2
            assert second['page'] == 2
            assert not {u['id'] for u in first['items']} & {u['id'] for u in second['items']}
            assert (await client.get(path, params={'page_size': 6})).status_code == 422
            assert (await client.get(path, params={'page': 0})).status_code == 422
    finally:
        app.dependency_overrides.clear()
