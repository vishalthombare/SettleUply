import json
import re
import secrets
from datetime import date, timedelta
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from app.core.security import aware, token_hash, decode_access, decode_ledger_read, access_token
from app.db.base import utcnow
from app.db.session import get_db
from app.exceptions import AppError
from app.main import app
from app.models import Contact, LedgerShare, OTPVerification, NotificationLog
from app.notifications.providers import Delivery
from app.schemas.inputs import TransactionInput, SettlementInput
from app.services.ledger_shares import LedgerShareService
from app.services.transactions import TransactionService, SettlementService
from app.utils.serialization import serialize

class Mail:
    def __init__(self): self.sent, self.fail = [], False
    async def send(self, recipient, subject, message, *, html=None):
        self.sent.append(dict(recipient=recipient, text=message, html=html))
        return Delivery(status='FAILED' if self.fail else 'SENT', provider_message_id='mock')

@pytest_asyncio.fixture
async def shared(db, monkeypatch):
    mail = Mail()
    monkeypatch.setattr('app.services.notifications.get_email_service', lambda: mail)
    monkeypatch.setattr('app.services.ledger_shares.generate_code', lambda: '123456')
    (await db.get(Contact, 1)).email = 'friend@example.com'
    await db.commit()
    return LedgerShareService(db, email=mail), mail

def raw_token(mail):
    return re.search(r'/share/([A-Za-z0-9_-]{64})', mail.sent[-1]['text']).group(1)

async def loan(db, kind='MONEY_LENT', amount='10000', currency='INR', owner=1, **kw):
    return await TransactionService(db).save(owner, TransactionInput(transaction_type=kind, amount=amount, currency=currency,
        contact_id=None if kind == 'PERSONAL_EXPENSE' else owner, purpose='Shared purpose', description='PRIVATE DESCRIPTION',
        reference_number='PRIVATE REFERENCE', transaction_date=date.today(), **kw))

@pytest.mark.parametrize('email', [None, 'invalid'])
async def test_send_requires_valid_email(db, shared, email):
    service, mail = shared
    (await db.get(Contact, 1)).email = email
    await db.commit()
    with pytest.raises(AppError) as error: await service.send(1, 1)
    assert error.value.status == 422 and not mail.sent

async def test_owner_and_active_contact_required(db, shared):
    service, mail = shared
    with pytest.raises(AppError) as error: await service.send(1, 2)
    assert error.value.status == 404
    (await db.get(Contact, 1)).is_active = False
    await db.commit()
    with pytest.raises(AppError) as error: await service.send(1, 1)
    assert error.value.status == 409 and not mail.sent

async def test_token_hash_expiry_masked_info_and_no_log_secrets(db, shared, monkeypatch):
    service, mail = shared
    before = utcnow()
    first = await service.send(1, 1)
    raw = raw_token(mail)
    share = await db.get(LedgerShare, first['id'])
    assert len(raw) == 64 and share.share_token_hash == token_hash(raw)
    assert before + timedelta(hours=48) <= aware(share.expires_at) <= utcnow() + timedelta(hours=48)
    assert raw not in json.dumps(serialize(share))
    assert set(await service.info(raw)) == {'valid', 'recipient', 'expires_at'}
    assert (await service.info(raw))['recipient'] == 'fr***@example.com'
    future = utcnow() + timedelta(minutes=2)
    monkeypatch.setattr('app.services.ledger_shares.utcnow', lambda: future)
    await db.commit()
    await service.send(1, 1)
    assert raw_token(mail) != raw
    logs = json.dumps(serialize(list((await db.scalars(select(NotificationLog))).all())))
    assert raw not in logs and '/share/' not in logs

@pytest.mark.parametrize('state', ['invalid', 'expired', 'revoked', 'archived'])
async def test_bad_links_reject_all_access(db, shared, state):
    service, mail = shared
    result = await service.send(1, 1)
    raw = raw_token(mail)
    share = await db.get(LedgerShare, result['id'])
    if state == 'invalid': raw = secrets.token_urlsafe(48)
    if state == 'expired': share.expires_at = utcnow() - timedelta(seconds=1)
    if state == 'revoked': await service.revoke(1, share.id)
    if state == 'archived': (await db.get(Contact, 1)).is_active = False
    await db.commit()
    for fn in [lambda: service.info(raw), lambda: service.request_otp(raw), lambda: service.verify(raw, '123456')]:
        with pytest.raises(AppError) as error: await fn()
        assert error.value.status in [404, 410]

async def test_otp_snapshot_cooldown_hashing(db, shared):
    service, mail = shared
    result = await service.send(1, 1)
    raw = raw_token(mail)
    (await db.get(Contact, 1)).email = 'changed@example.com'
    await db.commit()
    response = await service.request_otp(raw)
    assert response['resend_after'] == 60 and mail.sent[-1]['recipient'] == 'friend@example.com'
    row = await db.scalar(select(OTPVerification))
    assert row.ledger_share_id == result['id'] and row.user_id is None and row.otp_hash != '123456'
    assert aware(row.expires_at) <= utcnow() + timedelta(minutes=10)
    assert '123456' not in json.dumps(serialize(list((await db.scalars(select(NotificationLog))).all())))
    with pytest.raises(AppError) as error: await service.request_otp(raw)
    assert error.value.status == 429

async def test_otp_attempt_limit_expiry_resend_and_single_use(db, shared, monkeypatch):
    service, mail = shared
    await service.send(1, 1)
    raw = raw_token(mail)
    await service.request_otp(raw)
    for _ in range(5):
        with pytest.raises(AppError): await service.verify(raw, '000000')
    with pytest.raises(AppError) as error: await service.verify(raw, '123456')
    assert error.value.status == 429
    old = await db.scalar(select(OTPVerification))
    future = utcnow() + timedelta(minutes=2)
    monkeypatch.setattr('app.services.ledger_shares.utcnow', lambda: future)
    await db.commit()
    await service.request_otp(raw)
    latest = await db.scalar(select(OTPVerification).order_by(OTPVerification.id.desc()))
    latest.expires_at = utcnow() - timedelta(seconds=1)
    await db.commit()
    with pytest.raises(AppError): await service.verify(raw, '123456')
    latest.expires_at = utcnow() + timedelta(minutes=10)
    await db.commit()
    result = await service.verify(raw, '123456')
    assert decode_ledger_read(result['access_token'])['share_id'] == latest.ledger_share_id
    with pytest.raises(AppError): decode_access(result['access_token'])
    with pytest.raises(AppError): await service.verify(raw, '123456')

async def test_otp_cannot_cross_shares(db, shared, monkeypatch):
    service, mail = shared
    result = await service.send(1, 1)
    first = raw_token(mail)
    await service.request_otp(first)
    share = await db.get(LedgerShare, result['id'])
    future = utcnow() + timedelta(minutes=2)
    monkeypatch.setattr('app.services.ledger_shares.utcnow', lambda: future)
    await db.commit()
    await service.send(1, 1)
    second = raw_token(mail)
    with pytest.raises(AppError): await service.verify(second, '123456')
    assert (await service.verify(first, '123456'))['access_token']

async def test_abuse_limits_and_read_token_expiry(db, shared):
    service, mail = shared
    result = await service.send(1, 1)
    raw = raw_token(mail)
    with pytest.raises(AppError) as error: await service.send(1, 1)
    assert error.value.status == 429
    share = await db.get(LedgerShare, result['id'])
    share.otp_window_at, share.otp_request_count = utcnow(), 10
    await db.commit()
    with pytest.raises(AppError) as error: await service.request_otp(raw)
    assert error.value.status == 429
    share.otp_request_count = 0
    share.expires_at = utcnow() + timedelta(minutes=2)
    await db.commit()
    await service.request_otp(raw)
    verified = await service.verify(raw, '123456')
    assert aware(verified['expires_at']) == aware(share.expires_at)

async def test_safe_statement_scope_and_perspective(db, shared):
    service, mail = shared
    tx = await loan(db)
    await SettlementService(db).create(1, tx['id'], SettlementInput(amount='8000', currency='INR', settlement_date=date.today(), notes='SECRET SETTLEMENT'))
    await loan(db, kind='MONEY_BORROWED', amount='300', currency='MYR')
    await loan(db, kind='PERSONAL_EXPENSE', amount='999')
    await loan(db, owner=2, amount='555')
    statement = await service.statement(1, 1)
    assert statement.payables['INR'] == 2000 and statement.receivables['MYR'] == 300
    assert statement.history.total == 3
    output = statement.model_dump(mode='json')
    for forbidden in ['PRIVATE', 'SECRET', 'owner_user_id', 'contact_id', 'transaction_id', 'group_id', '555', '999']:
        assert forbidden not in json.dumps(output)
    assert {i.kind for i in statement.history.items} == {'Money received', 'Payment made', 'Money given'}
    assert 'id' not in output['history']['items'][0]
    await service.send(1, 1)
    assert 'You’ll pay: INR 2,000.00' in mail.sent[-1]['text']

async def test_latest_five_and_pagination(db, shared):
    service, mail = shared
    for i in range(7): await loan(db, amount=str(i + 1))
    await service.send(1, 1)
    assert mail.sent[-1]['text'].count('Shared purpose') == 5
    assert len((await service.statement(1, 1, 1, 5)).history.items) == 5
    assert len((await service.statement(1, 1, 2, 5)).history.items) == 2
    with pytest.raises(AppError): await service.statement(1, 1, 3, 5)

async def test_delivery_failure_does_not_change_finances(db, shared):
    service, mail = shared
    tx = await loan(db)
    mail.fail = True
    with pytest.raises(AppError) as error: await service.send(1, 1)
    assert error.value.status == 503
    share = await db.scalar(select(LedgerShare))
    assert not share.is_active and share.revoked_at
    assert (await TransactionService(db).details(1, tx['id']))['outstanding_amount'] == 10000
    assert (await db.scalar(select(NotificationLog))).status == 'FAILED'

async def test_public_api_permissions_and_revocation(db, shared):
    service, mail = shared
    tx = await loan(db)
    created = await service.send(1, 1)
    raw = raw_token(mail)
    async def override(): yield db
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            base = '/api/v1/public/ledger-share'
            info = await client.post(base + '/info', json={'token': raw})
            assert info.status_code == 200 and info.headers['cache-control'] == 'no-store'
            assert 'payables' not in info.text and 'friend@example.com' not in info.text
            assert (await client.post(base + '/request-otp', json={'token': raw, 'email': 'evil@example.com'})).status_code == 422
            assert (await client.post(base + '/request-otp', json={'token': raw})).status_code == 200
            verified = await client.post(base + '/verify-otp', json={'token': raw, 'otp': '123456'})
            assert verified.status_code == 200
            headers = {'Authorization': 'Bearer ' + verified.json()['data']['access_token']}
            ledger = await client.get(base + '/ledger', headers=headers)
            assert ledger.status_code == 200 and ledger.json()['data']['payables']['INR'] == '10000.0000'
            for method, path in [('GET','dashboard'),('GET','contacts'),('POST','transactions'),('PATCH',f'transactions/{tx["id"]}'),('DELETE',f'transactions/{tx["id"]}'),('POST',f'transactions/{tx["id"]}/settlements')]:
                assert (await client.request(method, '/api/v1/' + path, headers=headers, json={})).status_code == 401
            assert (await client.post(base + '/ledger', headers=headers, json={})).status_code == 405
            for token in [raw, access_token(1, 1)]:
                assert (await client.get(base + '/ledger', headers={'Authorization': 'Bearer ' + token})).status_code == 401
            with pytest.raises(AppError): await service.revoke(2, created['id'])
            await service.revoke(1, created['id'])
            assert (await client.get(base + '/ledger', headers=headers)).status_code == 410
            assert (await client.post(base + '/request-otp', json={'token': raw})).status_code == 410
    finally: app.dependency_overrides.pop(get_db, None)

async def test_empty_ledger_and_due_dates_beyond_email_five(db, shared):
    service, mail = shared
    empty = await service.statement(1, 1)
    assert empty.history.items == [] and empty.history.total == 0
    due = date.today() + timedelta(days=10)
    await loan(db, due_date=due)
    for _ in range(5): await loan(db, amount='1')
    await service.send(1, 1)
    assert str(due) in mail.sent[-1]['text']

async def test_failed_otp_delivery_invalidates_code(db, shared):
    service, mail = shared
    await service.send(1, 1)
    raw = raw_token(mail)
    mail.fail = True
    with pytest.raises(AppError) as error: await service.request_otp(raw)
    assert error.value.status == 503
    with pytest.raises(AppError): await service.verify(raw, '123456')

async def test_expired_read_jwt_and_wrong_permissions_rejected(db, shared):
    import jwt
    from app.core.config import get_settings
    now = utcnow()
    claims = dict(type='ledger_share', permission='read_only', share_id=1, aud='shared-ledger', iat=now-timedelta(hours=1), exp=now-timedelta(seconds=1))
    for permission in ['read_only', 'write']:
        claims['permission'] = permission
        if permission == 'write': claims['exp'] = now + timedelta(minutes=5)
        token = jwt.encode(claims, get_settings().jwt_secret, algorithm='HS256')
        with pytest.raises(AppError): decode_ledger_read(token)

async def test_cancelled_and_deleted_records_preserve_balance_rules(db, shared):
    service, _ = shared
    await loan(db, amount='500', status='CANCELLED')
    deleted = await loan(db, amount='900')
    await TransactionService(db).delete(1, deleted['id'])
    statement = await service.statement(1, 1)
    assert not statement.payables and not statement.receivables
    assert statement.history.total == 1
    assert statement.history.items[0].status == 'CANCELLED'
    assert statement.history.items[0].remaining_amount == 0

async def test_email_escapes_markup_and_keeps_three_decimal_currency(db, shared):
    service, mail = shared
    (await db.get(Contact, 1)).name = '<script>private()</script>'
    await db.commit()
    await loan(db, amount='1.125', currency='KWD')
    await service.send(1, 1)
    assert '<script>' not in mail.sent[-1]['html']
    assert '&lt;script&gt;' in mail.sent[-1]['html']
    assert 'KWD 1.125' in mail.sent[-1]['text']
