from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from app.core.security import access_token, token_hash
from app.db.base import utcnow
from app.db.session import get_db
from app.main import app
from app.models import User, UserSession, NotificationLog
from app.models.enums import Role, UserStatus
from app.notifications.providers import Delivery
from app.notifications.templates import account_approved_email
from app.services.notifications import NotificationService


@pytest.mark.parametrize('sent', [True, False])
async def test_approval_sends_once_and_delivery_failure_preserves_approval(db, monkeypatch, sent):
    admin = await db.get(User, 1)
    admin.role = Role.ADMIN
    user = await db.get(User, 2)
    user.status = UserStatus.PENDING_APPROVAL
    session = UserSession(user_id=1, refresh_token_hash=token_hash('approval'), expires_at=utcnow() + timedelta(days=1))
    db.add(session)
    await db.commit()
    provider = SimpleNamespace(send=AsyncMock(return_value=Delivery(status='SENT' if sent else 'FAILED')))
    async def deliver(user_id):
        await NotificationService(db, email=provider).account_approved(user_id)
    monkeypatch.setattr('app.api.v1.users.account_approved_notification', deliver)
    async def override():
        yield db
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            headers = {'Authorization': 'Bearer ' + access_token(1, session.id)}
            assert (await client.post('/api/v1/admin/users/2/approve', headers=headers)).status_code == 200
            assert (await client.post('/api/v1/admin/users/2/approve', headers=headers)).status_code == 409
        assert user.status == UserStatus.ACTIVE
        provider.send.assert_awaited_once()
        args = provider.send.call_args
        assert args.args[0] == 'bob@example.com'
        assert 'Hi Bob,' in args.args[2]
        assert '/auth/login' in args.kwargs['html']
        log = await db.scalar(select(NotificationLog).where(NotificationLog.notification_type == 'ACCOUNT_APPROVED'))
        assert log.status.value == ('SENT' if sent else 'FAILED')
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.parametrize('otp', [True, False])
def test_approval_template_matches_login_policy_and_escapes_name(otp):
    content = account_approved_email(name='<Bob & Co>', login_url='https://example.com/auth/login', login_otp_required=otp)
    assert ('one-time code' in content.text) is otp
    assert ('one-time code' in content.html) is otp
    assert '<Bob & Co>' not in content.html
    assert '&lt;Bob &amp; Co&gt;' in content.html
    assert 'https://example.com/auth/login' in content.text
    assert 'Record money lent or borrowed' in content.text


async def test_unapproved_account_gets_no_welcome_email(db):
    user = await db.get(User, 2)
    user.status = UserStatus.PENDING_APPROVAL
    await db.commit()
    provider = SimpleNamespace(send=AsyncMock())
    await NotificationService(db, email=provider).account_approved(2)
    provider.send.assert_not_called()
