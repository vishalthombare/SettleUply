from httpx import ASGITransport, AsyncClient
from sqlalchemy.exc import DBAPIError
from app.main import app
from app.db.session import get_db
from app.core.config import get_settings


async def test_database_failure_has_cors_and_does_not_log_sensitive_parameters(caplog):
    async def broken_db():
        raise DBAPIError('INSERT sensitive_table', {'otp': 'private-code'}, Exception('private-provider-detail'))
        yield  # Keep the dependency an async generator.
    app.dependency_overrides[get_db] = broken_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            response = await client.post('/api/v1/public/ledger-share/info', json={'token': 'a' * 64},
                headers={'Origin': get_settings().frontend_url.rstrip('/')})
        assert response.status_code == 500
        assert response.headers['access-control-allow-origin'] == get_settings().frontend_url.rstrip('/')
        assert response.headers['cache-control'] == 'no-store'
        assert response.json()['success'] is False
        for secret in ['private-code', 'private-provider-detail', 'INSERT sensitive_table']:
            assert secret not in caplog.text and secret not in response.text
    finally:
        app.dependency_overrides.pop(get_db, None)
