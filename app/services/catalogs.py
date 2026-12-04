from sqlalchemy import select, or_, func, text
from app.models import Contact, Transaction, User
from app.models.enums import TransactionType as TT, TransactionStatus as TS
from app.services.balances import BalanceCalculationService
from app.utils.serialization import serialize
from app.exceptions import AppError
from app.repositories.base import Repository
from app.services.contact_identity import match_contact, phone_key


class ContactService(Repository):
    async def list(self, user_id, page, page_size, search=None, active=True, balance_filter=None, favourites_only=False):
        balance = BalanceCalculationService(self.db)
        rows = balance.outstanding_query(user_id).subquery()
        owed = select(rows.c.contact_id).where(rows.c.outstanding > 0)
        net = balance.person_balances_query(user_id).subquery()
        people = select(net.c.contact_id)
        query = select(Contact).where(Contact.user_id == user_id)
        if favourites_only:
            query = query.where(Contact.is_favourite.is_(True))
        if active is not None:
            query = query.where(Contact.is_active == active)
        if search:
            query = query.where(Contact.name.ilike(f'%{search}%'))
        if balance_filter == 'owes_me':
            query = query.where(Contact.id.in_(people.where(net.c.net > 0)))
        elif balance_filter == 'i_owe':
            query = query.where(Contact.id.in_(people.where(net.c.net < 0)))
        elif balance_filter == 'settled':
            query = query.where(~Contact.id.in_(people.where(net.c.net != 0)))
        elif balance_filter == 'overdue':
            query = query.where(Contact.id.in_(owed.where(rows.c.due_date < await balance.today(user_id))))
        elif balance_filter:
            raise AppError(422, 'Unknown balance filter')
        result = await self.page(query.order_by(Contact.is_favourite.desc(), Contact.name, Contact.id), page, page_size)
        items = []
        for contact in result['items']:
            totals = await balance.totals(user_id, contact.id)
            item = await self.describe(contact)
            item['balances'] = [{'currency': currency, 'direction': direction, 'amount': amount}
                                for key, direction in [('receivables', 'receivable'), ('payables', 'payable')]
                                for currency, amount in totals[key].items() if amount > 0]
            items.append(item)
        result['items'] = items
        return result

    async def describe(self, contact):
        try:
            match = await match_contact(self.db, contact.user_id, contact.email, phone_key(contact.phone, contact.country_code))
            status = 'registered' if match else ('email_required' if not contact.email else 'not_registered')
        except AppError:
            match, status = None, 'check_details'
        result = serialize(contact)
        result.pop('linked_user_id', None)
        result['registration_status'] = status
        result['can_invite'] = bool(contact.email and contact.is_active and status == 'not_registered')
        return result

    async def save(self, user_id, data, resource_id=None):
        await self.db.scalar(select(User).where(User.id == user_id).with_for_update())
        obj = await self.owned(Contact, resource_id, user_id) if resource_id else Contact(user_id=user_id)
        values = data.model_dump()
        values['email'] = values['email'].strip().lower() if values['email'] else None
        key = phone_key(values['phone'], values['country_code'])
        if values['phone'] and not key:
            raise AppError(422, 'Include a country code for this phone number')
        values['phone'] = key
        existing = (await self.db.scalars(select(Contact).where(Contact.user_id == user_id))).all()
        for other in existing:
            if other.id == resource_id:
                continue
            try:
                other_phone = phone_key(other.phone, other.country_code)
            except AppError:
                other_phone = None
            if (values['email'] and (other.email or '').lower() == values['email']) or (key and key == other_phone):
                raise AppError(409, 'This person is already in your contacts. Edit or restore the existing contact.')
        match = await match_contact(self.db, user_id, values['email'], key)
        for name, value in values.items():
            setattr(obj, name, value)
        obj.linked_user_id = match.id if match else None
        self.db.add(obj)
        await self.db.commit()
        return obj

    async def favourite(self, user_id, resource_id, value):
        obj = await self.owned(Contact, resource_id, user_id)
        obj.is_favourite = value
        await self.db.commit()
        return await self.describe(obj)

    async def archive(self, user_id, resource_id):
        obj = await self.owned(Contact, resource_id, user_id)
        obj.is_active = False
        await self.db.commit()


def catalog_name_key(name: str) -> str:
    return name.strip().casefold()


async def lock_shared_catalogs(db):
    # Serialize name checks with other admin writes and the catalog seed.
    if db.get_bind().dialect.name == 'postgresql':
        await db.execute(text('SELECT pg_advisory_xact_lock(723451)'))


class CatalogService(Repository):
    async def list(self, model, user_id, page, page_size):
        return await self.page(select(model).where(or_(model.user_id == user_id, model.is_system.is_(True)), model.is_active.is_(True)).order_by(model.name, model.id), page, page_size)

    async def list_shared(self, model, page, page_size):
        query = select(model).where(model.is_system.is_(True)).order_by(model.name, model.id)
        return await self.page(query, page, page_size)

    async def save_shared(self, model, data, resource_id=None):
        await lock_shared_catalogs(self.db)
        obj = model(is_system=True, user_id=None)
        if resource_id is not None:
            obj = await self.db.scalar(select(model).where(model.id == resource_id, model.is_system.is_(True)).with_for_update())
            if obj is None:
                raise AppError(404, 'Catalog entry not found')
        key = catalog_name_key(data.name)
        name_changed = resource_id is None or key != catalog_name_key(obj.name)
        restoring = data.is_active and not obj.is_active
        if name_changed or restoring:
            names = select(model.name).where(model.is_system.is_(True))
            if resource_id is not None:
                names = names.where(model.id != resource_id)
            if any(catalog_name_key(name) == key for name in await self.db.scalars(names)):
                raise AppError(409, 'A shared option with this name already exists.')
        for key, value in data.model_dump().items():
            setattr(obj, key, value)
        self.db.add(obj)
        await self.db.commit()
        return obj
