import importlib.util
from io import StringIO
from pathlib import Path
from alembic.migration import MigrationContext
from alembic.operations import Operations


def test_postgres_migration_compiles_without_connecting_to_database():
    path = Path(__file__).parents[1] / 'alembic/versions/c37e209ad681_secure_ledger_shares.py'
    spec = importlib.util.spec_from_file_location('share_migration', path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    output = StringIO()
    context = MigrationContext.configure(dialect_name='postgresql', opts={'as_sql': True, 'output_buffer': output})
    with Operations.context(context): migration.upgrade()
    sql = output.getvalue()
    assert 'BIGINT GENERATED ALWAYS AS IDENTITY' in sql
    assert 'CREATE TABLE ledger_shares' in sql
    assert 'SHARED_LEDGER_ACCESS' in sql
    assert 'FOREIGN KEY(ledger_share_id)' in sql
    assert 'UNIQUE (share_token_hash)' in sql


def test_followup_migration_widens_storage_for_every_otp_purpose():
    from app.models import OTPVerification
    from app.models.enums import OTPPurpose
    path = Path(__file__).parents[1] / 'alembic/versions/d48f391b7a02_widen_otp_purpose.py'
    spec = importlib.util.spec_from_file_location('otp_width_migration', path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    output = StringIO()
    context = MigrationContext.configure(dialect_name='postgresql', opts={'as_sql': True, 'output_buffer': output})
    with Operations.context(context): migration.upgrade()
    width = OTPVerification.__table__.c.purpose.type.length
    assert width >= max(len(p.value) for p in OTPPurpose)
    assert f'ALTER TABLE otp_verifications ALTER COLUMN purpose TYPE VARCHAR({width})' in output.getvalue()
    assert migration.down_revision == 'c37e209ad681'
