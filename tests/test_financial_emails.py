from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
from app.notifications.providers import Delivery
from app.services.notifications import NotificationService
from test_dashboard_balances import add_transaction, repay


@pytest.mark.parametrize('kind', ['MONEY_LENT', 'MONEY_BORROWED', 'PERSONAL_EXPENSE'])
async def test_named_transaction_email(db, kind):
    tx = await add_transaction(db, kind, '10000')
    provider = SimpleNamespace(send=AsyncMock(return_value=Delivery(status='SENT')))
    await NotificationService(db, email=provider).financial(1, 'TRANSACTION',
        contact_id=None if kind == 'PERSONAL_EXPENSE' else 1, transaction_id=tx['id'], email_override=True)
    call = provider.send.call_args
    assert 'Hi Alice' in call.args[2]
    assert 'INR 10,000.00' in call.args[2]
    assert 'Dashboard balance test' in call.args[2]
    assert '/auth/login' in call.kwargs['html']
    expected = {'MONEY_LENT': 'lent to you', 'MONEY_BORROWED': 'borrowed from you', 'PERSONAL_EXPENSE': 'your personal expense'}
    assert expected[kind] in call.args[2]


@pytest.mark.parametrize('kind', ['MONEY_LENT', 'MONEY_BORROWED'])
async def test_settlement_uses_exact_repayment(db, kind):
    tx = await add_transaction(db, kind, '10000')
    first = await repay(db, tx, '2000')
    await repay(db, tx, '1000')
    provider = SimpleNamespace(send=AsyncMock(return_value=Delivery(status='SENT')))
    await NotificationService(db, email=provider).financial(1, 'SETTLEMENT', contact_id=1,
        transaction_id=tx['id'], settlement_id=first.id, email_override=True)
    body = provider.send.call_args.args[2]
    assert 'INR 2,000.00' in body
    assert 'INR 10,000.00' not in body
    assert ('received from you' if kind == 'MONEY_LENT' else 'sent to you') in body


@pytest.mark.parametrize('delivery', ['SENT', 'FAILED'])
async def test_contact_notification_includes_two_entries_and_protected_share(db, delivery):
    import re
    from sqlalchemy import select
    from app.models import Contact, LedgerShare
    from app.services.ledger_shares import LedgerShareService
    contact = await db.get(Contact, 1)
    contact.email = 'recipient@example.com'
    await db.commit()
    for amount in ['100', '200', '300']:
        tx = await add_transaction(db, 'MONEY_LENT', amount)
    provider = SimpleNamespace(send=AsyncMock(return_value=Delivery(status=delivery)))
    await NotificationService(db, email=provider).financial(1, 'TRANSACTION', contact_id=1,
        transaction_id=tx['id'], email_override=True)
    body = provider.send.call_args.args[2]
    assert body.count('Money received') == 2
    assert 'INR 200.00' in body
    assert 'INR 100.00' not in body
    assert 'No account or login needed' in body
    token = re.search(r'/share/([A-Za-z0-9_-]{64})', body).group(1)
    share = await db.scalar(select(LedgerShare))
    assert share.share_token_hash != token
    assert share.contact_id == 1
    assert share.is_active is (delivery == 'SENT')
    if delivery == 'SENT':
        info = await LedgerShareService(db).info(token)
        assert info['recipient'] == 're***@example.com'
    else:
        assert share.revoked_at is not None


async def test_disabled_notification_does_not_create_share(db):
    from sqlalchemy import select, func
    from app.models import LedgerShare, Contact
    contact = await db.get(Contact, 1)
    contact.email = 'recipient@example.com'
    await db.commit()
    tx = await add_transaction(db, 'MONEY_LENT', '100')
    provider = SimpleNamespace(send=AsyncMock(return_value=Delivery(status='SENT')))
    await NotificationService(db, email=provider).financial(1, 'TRANSACTION', contact_id=1,
        transaction_id=tx['id'], email_override=False)
    provider.send.assert_not_called()
    assert await db.scalar(select(func.count()).select_from(LedgerShare)) == 0
