from typing import Annotated
from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials
from app.api.dependencies import DB, CurrentUser, bearer
from app.core.security import decode_ledger_read
from app.db.base import utcnow
from app.exceptions import AppError
from app.schemas.inputs import PageParams
from app.schemas.shared_ledger import ShareLinkInput, ShareVerifyInput
from app.services.ledger_shares import LedgerShareService
from app.services.reminders import ReminderService
from app.utils.serialization import ok

router = APIRouter(tags=['shared statements'])


@router.get('/contacts/{contact_id}/reminders/preview')
async def preview(contact_id: int, db: DB, user: CurrentUser):
    return ok(await LedgerShareService(db).preview(user.id, contact_id))


@router.post('/contacts/{contact_id}/reminders/send')
async def send(contact_id: int, db: DB, user: CurrentUser):
    return ok(await ReminderService(db).send_contact(user.id, contact_id), 'Reminder sent')


@router.get('/contacts/{contact_id}/ledger-shares')
async def history(contact_id: int, db: DB, user: CurrentUser, pagination: Annotated[PageParams, Depends()]):
    return ok(await LedgerShareService(db).history(user.id, contact_id, pagination.page, pagination.page_size))


@router.post('/ledger-shares/{share_id}/revoke')
async def revoke(share_id: int, db: DB, user: CurrentUser):
    return ok(await LedgerShareService(db).revoke(user.id, share_id))


# Tokens are in request bodies, not API URLs, to keep them out of access logs.
@router.post('/public/ledger-share/info')
async def info(data: ShareLinkInput, db: DB):
    return ok(await LedgerShareService(db).info(data.token))


@router.post('/public/ledger-share/request-otp')
async def request_otp(data: ShareLinkInput, db: DB):
    return ok(await LedgerShareService(db).request_otp(data.token))


@router.post('/public/ledger-share/verify-otp')
async def verify(data: ShareVerifyInput, db: DB):
    return ok(await LedgerShareService(db).verify(data.token, data.otp))


async def shared_access(db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    if credentials is None:
        raise AppError(401, 'Verify your email to view this statement')
    claims = decode_ledger_read(credentials.credentials)
    return await LedgerShareService(db).validate(share_id=claims['share_id'])


@router.get('/public/ledger-share/ledger')
async def ledger(db: DB, share: Annotated[object, Depends(shared_access)], pagination: Annotated[PageParams, Depends()]):
    statement = await LedgerShareService(db).statement(share.owner_user_id, share.contact_id, pagination.page, pagination.page_size)
    share.last_accessed_at = utcnow()
    await db.commit()
    return ok(statement.model_dump(mode='json'))
