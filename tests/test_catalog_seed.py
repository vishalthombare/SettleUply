from sqlalchemy import select
from app.models import Category, PaymentMethod
from app.cli.seed import seed_catalogs


async def test_seed_preserves_existing_entries_and_avoids_case_duplicates(db):
    existing = PaymentMethod(name=' Bank Transfer ', is_system=True, user_id=None)
    custom = Category(name='Food', is_system=False, user_id=1)
    db.add_all([existing, custom])
    await db.commit()
    existing_id = existing.id
    await seed_catalogs(db)
    await seed_catalogs(db)
    methods = list((await db.scalars(select(PaymentMethod))).all())
    bank = [m for m in methods if m.name.strip().casefold() == 'bank transfer']
    assert len(bank) == 1 and bank[0].id == existing_id
    assert {'cash', 'wallet', 'duitnow'} <= {m.name.casefold() for m in methods}
    categories = list((await db.scalars(select(Category))).all())
    assert len([c for c in categories if c.name == 'Food']) == 2
    assert (await db.get(Category, custom.id)).user_id == 1
    assert {'Health', 'Education', 'Transport'} <= {c.name for c in categories if c.is_system}
