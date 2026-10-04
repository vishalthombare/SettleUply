from datetime import date, timedelta
from decimal import Decimal

from app.models import Contact
from app.schemas.inputs import TransactionInput
from app.services.dashboard import DashboardService, DASHBOARD_SECTIONS
from app.services.transactions import TransactionService
from test_dashboard_balances import add_transaction, repay


async def test_dashboard_pages_bound_all_lists_and_keep_totals(db):
    for i in range(7):
        contact = Contact(user_id=1, name=f'Person {i}')
        db.add(contact)
        await db.flush()
        tx = await TransactionService(db).save(1, TransactionInput(
            transaction_type='MONEY_LENT', amount='100', currency='INR',
            contact_id=contact.id, purpose='Pagination', transaction_date=date.today() - timedelta(days=10),
            due_date=date.today() + timedelta(days=i - 3),
        ))
        await repay(db, tx, '10')
    await add_transaction(db, 'MONEY_LENT', '999', user_id=2, due_date=date.today())
    service = DashboardService(db)
    dashboard = await service.load(1)
    assert dashboard['net_balances'] == {'INR': Decimal('630')}
    for section in DASHBOARD_SECTIONS:
        assert len(dashboard[section]) <= 5
    assert len(dashboard['overdue']) + len(dashboard['due_soon']) == 5
    for section, total in [('recent_activity', 14), ('horizon', 7), ('people_balances', 7), ('recent_settlements', 7)]:
        first = await service.list_page(1, section, 1)
        second = await service.list_page(1, section, 2)
        assert first['total'] == second['total'] == total
        assert first['page_size'] == second['page_size'] == 5
        assert len(first['items']) == 5
        assert len(second['items']) == min(5, total - 5)
        key = lambda row: (row.get('kind'), row.get('id', row.get('contact_id')))
        assert not ({key(row) for row in first['items']} & {key(row) for row in second['items']})
    horizon = (await service.list_page(1, 'horizon'))['items']
    assert [t['due_date'] for t in horizon] == sorted(t['due_date'] for t in horizon)
    assert all(t['kind'] == 'SETTLEMENT' for t in dashboard['recent_settlements'])
    assert (await service.list_page(1, 'group_activity'))['total'] == 0


async def test_empty_and_out_of_range_pages(db):
    for section in DASHBOARD_SECTIONS:
        result = await DashboardService(db).list_page(1, section, 3)
        assert result == {'items': [], 'page': 3, 'page_size': 5, 'total': 0, 'total_pages': 0}


async def test_group_activity_pages_only_group_expenses(db):
    from sqlalchemy import select
    from app.models import User, GroupMember
    from app.services.groups import GroupService
    from app.schemas.inputs import GroupInput, GroupExpenseInput, SplitInput

    groups = GroupService(db)
    group = await groups.save(await db.get(User, 1), GroupInput(name='Trip', default_currency='INR'))
    owner = await db.scalar(select(GroupMember).where(GroupMember.group_id == group.id, GroupMember.user_id == 1))
    for i in range(7):
        await groups.save_expense(1, group.id, GroupExpenseInput(
            title=f'Expense {i}', amount='100', currency='INR', paid_by_member_id=owner.id,
            expense_date=date.today(), split_type='EQUAL', splits=[SplitInput(group_member_id=owner.id)],
        ))
    await add_transaction(db, 'PERSONAL_EXPENSE', '500')
    service = DashboardService(db)
    first = await service.list_page(1, 'group_activity')
    second = await service.list_page(1, 'group_activity', 2)
    assert first['total'] == second['total'] == 7
    assert len(first['items']) == 5
    assert len(second['items']) == 2
    assert all(t['kind'] == 'GROUP_EXPENSE' for t in first['items'] + second['items'])
    assert not ({t['id'] for t in first['items']} & {t['id'] for t in second['items']})
    assert (await service.list_page(2, 'group_activity'))['total'] == 0


async def test_dashboard_list_api_validates_page_section_and_auth(db):
    from httpx import ASGITransport, AsyncClient
    from app.core.security import access_token, token_hash
    from app.db.base import utcnow
    from app.db.session import get_db
    from app.main import app
    from app.models import UserSession

    for i in range(7):
        await add_transaction(db, 'PERSONAL_EXPENSE', '10')
    session = UserSession(user_id=1, refresh_token_hash=token_hash('pagination'), expires_at=utcnow() + timedelta(days=1))
    db.add(session)
    await db.commit()
    async def override_db():
        yield db
    app.dependency_overrides[get_db] = override_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
            headers = {'Authorization': 'Bearer ' + access_token(1, session.id)}
            url = '/api/v1/dashboard/lists/recent_activity'
            result = await client.get(url, params={'page': 2}, headers=headers)
            assert result.status_code == 200
            assert len(result.json()['data']['items']) == 2
            assert result.json()['data']['total'] == 7
            assert (await client.get(url, params={'page': 0}, headers=headers)).status_code == 422
            assert (await client.get('/api/v1/dashboard/lists/invalid', headers=headers)).status_code == 422
            assert (await client.get(url)).status_code == 401
    finally:
        app.dependency_overrides.pop(get_db, None)
