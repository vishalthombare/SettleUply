import asyncio
from sqlalchemy import select
from app.db.session import SessionLocal
from app.models import Category, PaymentMethod
from app.services.catalogs import catalog_name_key, lock_shared_catalogs

CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Rent', 'Health', 'Education', 'Travel', 'Other', 'Loan', 'Entertainment', 'Medical']
PAYMENT_METHODS = ['Cash', 'Bank transfer', 'UPI', 'Debit card', 'Credit card', 'Wallet', 'Other', 'DuitNow', "Touch 'n Go"]


async def seed_catalogs(db):
    await lock_shared_catalogs(db)
    for model, names in [(Category, CATEGORIES), (PaymentMethod, PAYMENT_METHODS)]:
        existing = {catalog_name_key(name) for name in (await db.scalars(select(model.name).where(model.is_system.is_(True)))).all()}
        for name in names:
            key = catalog_name_key(name)
            if key not in existing:
                db.add(model(name=name, is_system=True, user_id=None))
                existing.add(key)
    await db.commit()


async def main():
    async with SessionLocal() as db:
        await seed_catalogs(db)
    print('Default categories and payment methods ready')


if __name__ == '__main__':
    asyncio.run(main())
