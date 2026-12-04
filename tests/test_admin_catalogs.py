from datetime import timedelta

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.security import access_token, token_hash
from app.db.base import utcnow
from app.db.session import get_db
from app.main import app
from app.models import Category, PaymentMethod, User, UserSession
from app.models.enums import Role


@pytest.mark.parametrize(('catalog', 'model', 'field'), [
    ('categories', Category, 'category_id'),
    ('payment-methods', PaymentMethod, 'payment_method_id'),
])
async def test_admin_manages_shared_options_without_losing_previous_selections(db, catalog, model, field):
    admin = await db.get(User, 1)
    admin.role = Role.ADMIN
    private = model(user_id=2, name='Personal option')
    sessions = [
        UserSession(user_id=i, refresh_token_hash=token_hash(f'catalog-{i}'),
                    expires_at=utcnow() + timedelta(days=1))
        for i in (1, 2)
    ]
    db.add_all([private, *sessions])
    await db.commit()
    admin_headers, user_headers = [
        {'Authorization': 'Bearer ' + access_token(session.user_id, session.id)}
        for session in sessions
    ]

    async def override_db():
        yield db

    app.dependency_overrides[get_db] = override_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            admin_url = f'/api/v1/admin/{catalog}'
            user_url = f'/api/v1/{catalog}'
            assert (await client.post(admin_url, headers=user_headers, json={'name': 'Denied'})).status_code == 403
            assert (await client.post(user_url, headers=user_headers, json={'name': 'Denied'})).status_code == 405
            assert (await client.patch(f'{admin_url}/{private.id}', headers=admin_headers,
                                       json={'name': 'Denied'})).status_code == 404

            created = await client.post(admin_url, headers=admin_headers, json={'name': 'Shared option'})
            assert created.status_code == 201
            shared = created.json()['data']
            assert shared['is_system'] and shared['user_id'] is None
            duplicate = await client.post(admin_url, headers=admin_headers, json={'name': '  SHARED option  '})
            assert duplicate.status_code == 409
            assert 'already exists' in duplicate.json()['message']
            options = await client.get(user_url, headers=user_headers)
            assert {entry['name'] for entry in options.json()['data']['items']} == {
                'Shared option', 'Personal option',
            }
            payload = {
                'transaction_type': 'PERSONAL_EXPENSE', 'amount': '25.00', 'currency': 'INR',
                'transaction_date': '2026-11-01', 'purpose': 'Test expense', field: shared['id'],
                'notify_email': False, 'notify_sms': False,
            }
            created = await client.post('/api/v1/transactions', headers=user_headers, json=payload)
            assert created.status_code == 201
            transaction_id = created.json()['data']['id']
            archived = await client.patch(f"{admin_url}/{shared['id']}", headers=admin_headers,
                                          json={'name': shared['name'], 'is_active': False})
            assert archived.status_code == 200
            duplicate = await client.post(admin_url, headers=admin_headers, json={'name': 'shared option'})
            assert duplicate.status_code == 409
            admin_list = await client.get(admin_url, headers=admin_headers)
            assert [(item['id'], item['is_active']) for item in admin_list.json()['data']['items']] == [
                (shared['id'], False),
            ]
            options = await client.get(user_url, headers=user_headers)
            assert [item['id'] for item in options.json()['data']['items']] == [private.id]
            rejected = await client.post('/api/v1/transactions', headers=user_headers, json=payload)
            assert rejected.status_code == 422
            edit = await client.patch(f'/api/v1/transactions/{transaction_id}', headers=user_headers,
                                      json={**payload, 'description': 'Edited after archive'})
            assert edit.status_code == 200
            assert edit.json()['data'][field] == shared['id']
            restored = await client.patch(f"{admin_url}/{shared['id']}", headers=admin_headers,
                                          json={'name': 'Shared Option', 'is_active': True})
            assert restored.status_code == 200
            assert restored.json()['data']['is_active']
            second = await client.post(admin_url, headers=admin_headers, json={'name': 'Another option'})
            assert second.status_code == 201
            second_id = second.json()['data']['id']
            rename = await client.patch(f'{admin_url}/{second_id}', headers=admin_headers,
                                        json={'name': 'sHaReD oPtIoN'})
            assert rename.status_code == 409
    finally:
        app.dependency_overrides.pop(get_db, None)
