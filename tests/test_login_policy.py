from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
from sqlalchemy import select
from app.models import User, UserSession, OTPVerification
from app.models.enums import UserStatus, Role
from app.core.security import hash_password
from app.schemas.inputs import Login
from app.services.auth import AuthService
from app.services.users import UserService
from app.exceptions import AppError


async def test_password_only_issues_session_without_otp(db):
    user = await db.get(User, 1)
    user.password_hash = hash_password('Password123')
    user.login_otp_required = False
    await db.commit()
    service = AuthService(db)
    service.issue_otp = AsyncMock()
    result, raw = await service.login(Login(email=user.email, password='Password123'), SimpleNamespace(client=None, headers={}))
    assert result['access_token'] and raw
    assert user.last_login_at is not None
    service.issue_otp.assert_not_called()
    assert await db.scalar(select(OTPVerification)) is None
    assert await db.scalar(select(UserSession)) is not None


@pytest.mark.parametrize('status', [UserStatus.SUSPENDED, UserStatus.PENDING_APPROVAL, UserStatus.REJECTED])
async def test_password_only_still_checks_account_status(db, status):
    user = await db.get(User, 1)
    user.password_hash = hash_password('Password123')
    user.login_otp_required = False
    user.status = status
    await db.commit()
    with pytest.raises(AppError):
        await AuthService(db).login(Login(email=user.email, password='Password123'))
    assert await db.scalar(select(UserSession)) is None


async def test_policy_change_revokes_sessions_and_protects_admin(db):
    admin = await db.get(User, 2)
    admin.role = Role.ADMIN
    user = await db.get(User, 1)
    assert user.login_otp_required is True
    await AuthService(db).new_session(user, SimpleNamespace(client=None, headers={}))
    await db.commit()
    await UserService(db).login_settings(admin, user.id, False)
    assert user.login_otp_required is False
    assert (await db.scalar(select(UserSession))).revoked_at is not None
    with pytest.raises(AppError):
        await UserService(db).login_settings(admin, admin.id, False)
