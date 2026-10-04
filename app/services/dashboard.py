from datetime import timedelta
from decimal import Decimal
from typing import Literal
from sqlalchemy import select, func
from app.models import Transaction, Contact
from app.models.enums import TransactionType, TransactionStatus
from app.repositories.base import Repository
from app.services.balances import BalanceCalculationService
from app.services.ledger import LedgerService


DashboardSection = Literal['recent_activity', 'horizon', 'people_balances', 'group_activity', 'recent_settlements']
DASHBOARD_SECTIONS = ('recent_activity', 'horizon', 'people_balances', 'group_activity', 'recent_settlements')
PAGE_SIZE = 5


class DashboardService(Repository):
    async def load(self, user_id):
        balance = BalanceCalculationService(self.db)
        totals = await balance.totals(user_id)
        # Personal lending and borrowing only; never combine different currencies.
        net_balances = {
            currency: totals['receivables'].get(currency, Decimal('0')) - totals['payables'].get(currency, Decimal('0'))
            for currency in sorted(totals['receivables'].keys() | totals['payables'].keys())
        }
        today = await balance.today(user_id)
        monthly = (await self.db.execute(select(Transaction.currency, func.sum(Transaction.amount)).where(Transaction.user_id == user_id, Transaction.deleted_at.is_(None), Transaction.status != TransactionStatus.CANCELLED, Transaction.transaction_type == TransactionType.PERSONAL_EXPENSE, Transaction.transaction_date >= today.replace(day=1), Transaction.transaction_date <= today).group_by(Transaction.currency))).all()
        pages = {section: await self.list_page(user_id, section) for section in DASHBOARD_SECTIONS}
        horizon = pages['horizon']['items']
        return {**totals, 'net_balances': net_balances,
                'personal_expenses_this_month': dict(monthly),
                **{section: page['items'] for section, page in pages.items()},
                'overdue': [t for t in horizon if t['due_date'] < today.isoformat()],
                'due_soon': [t for t in horizon if t['due_date'] >= today.isoformat()],
                'pagination': {section: {k: v for k, v in page.items() if k != 'items'}
                               for section, page in pages.items()}}

    async def list_page(self, user_id, section: DashboardSection, page=1):
        if section in ('recent_activity', 'recent_settlements', 'group_activity'):
            kinds = {'recent_activity': None, 'recent_settlements': 'SETTLEMENT', 'group_activity': 'GROUP_EXPENSE'}
            return await LedgerService(self.db).activity(user_id, page, PAGE_SIZE, kind=kinds[section])
        balance = BalanceCalculationService(self.db)
        if section == 'horizon':
            today = await balance.today(user_id)
            query = select(Transaction).where(
                Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
                Transaction.transaction_type != TransactionType.PERSONAL_EXPENSE,
                Transaction.status.in_([TransactionStatus.OPEN, TransactionStatus.PARTIALLY_SETTLED, TransactionStatus.OVERDUE]),
                Transaction.due_date <= today + timedelta(days=7),
            ).order_by(Transaction.due_date, Transaction.id)
            result = await self.page(query, page, PAGE_SIZE)
            result['items'] = [await balance.describe(t, today) for t in result['items']]
            return result
        people_rows = balance.person_balances_query(user_id).subquery()
        query = select(people_rows.c.contact_id, Contact.name, people_rows.c.currency, people_rows.c.net).join(
            Contact, Contact.id == people_rows.c.contact_id
        ).where(people_rows.c.net != 0).order_by(Contact.name, Contact.id, people_rows.c.currency)
        total = await self.db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
        people = (await self.db.execute(query.offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE))).mappings().all()
        items = [dict(contact_id=p['contact_id'], name=p['name'], currency=p['currency'],
                      transaction_type=TransactionType.MONEY_LENT if p['net'] > 0 else TransactionType.MONEY_BORROWED,
                      amount=abs(p['net'])) for p in people]
        return {'items': items, 'page': page, 'page_size': PAGE_SIZE, 'total': total,
                'total_pages': (total + PAGE_SIZE - 1) // PAGE_SIZE}
