import asyncio
from sqlalchemy import select, text
from app.db.session import SessionLocal
from app.models import Category, PaymentMethod

CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Rent', 'Health', 'Education', 'Travel', 'Other', 'Loan', 'Entertainment', 'Medical']
PAYMENT_METHODS = ['Cash', 'Bank transfer', 'UPI', 'Debit card', 'Credit card', 'Wallet', 'Other', 'DuitNow', "Touch 'n Go"]


async def seed_catalogs(db):
    if db.bind.dialect.name == 'postgresql':
        await db.execute(text('SELECT pg_advisory_xact_lock(723451)'))
    for model, names in [(Category, CATEGORIES), (PaymentMethod, PAYMENT_METHODS)]:
        existing = {name.casefold() for name in (await db.scalars(select(model.name).where(model.is_system.is_(True)))).all()}
        for name in names:
            if name.casefold() not in existing:
                db.add(model(name=name, is_system=True, user_id=None))
                existing.add(name.casefold())
    await db.commit()


async def main():
    async with SessionLocal() as db:
        await seed_catalogs(db)
    print('Default categories and payment methods ready')


if __name__ == '__main__':
    asyncio.run(main())
