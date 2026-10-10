"""Central role policy for every /api/v1 route; new routes default to USER-only."""
from typing import Annotated
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials
from app.api.dependencies import DB, bearer, current_user
from app.exceptions import AppError
from app.models.enums import Role

# Exact method/path pairs: avoid accidentally exempting new routes under a prefix.
PUBLIC_ROUTES = {
    ('POST', '/api/v1/auth/' + action)
    for action in ('register', 'verify-otp', 'resend-otp', 'login', 'verify-login-otp',
                   'resend-login-otp', 'refresh', 'logout', 'forgot-password', 'reset-password')
} | {
    ('GET', '/api/v1/currencies'),
    ('POST', '/api/v1/public/ledger-share/info'),
    ('POST', '/api/v1/public/ledger-share/request-otp'),
    ('POST', '/api/v1/public/ledger-share/verify-otp'),
    # This route validates its own separate, OTP-issued ledger token.
    ('GET', '/api/v1/public/ledger-share/ledger'),
}
SHARED_ACCOUNT_ROUTES = {
    ('GET', '/api/v1/users/me'),
    ('PATCH', '/api/v1/users/me'),
    ('POST', '/api/v1/auth/change-password'),
}


def route_access(method: str, path: str):
    if (method, path) in PUBLIC_ROUTES:
        return 'public'
    if (method, path) in SHARED_ACCOUNT_ROUTES:
        return 'account'
    if path == '/api/v1/admin' or path.startswith('/api/v1/admin/'):
        return Role.ADMIN
    return Role.USER


async def enforce_roles(request: Request, db: DB,
                        credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    access = route_access(request.method, request.url.path)
    if access == 'public':
        return
    # Uses the current database role, account status and session validity, not client claims.
    user = await current_user(db, credentials)
    if access == 'account' and user.role in (Role.USER, Role.ADMIN):
        return
    if user.role != access:
        message = 'Administrator access required' if access == Role.ADMIN else 'This API is available only to personal user accounts'
        raise AppError(403, message)
