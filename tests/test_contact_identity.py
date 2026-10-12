from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
from sqlalchemy import select
from app.models import User, Contact, NotificationLog
from app.models.enums import Role, UserStatus
from app.schemas.inputs import ContactInput
from app.services.catalogs import ContactService
from app.services.users import UserService
from app.services.contact_identity import phone_key
from app.services.contact_invitations import invite_contact
from app.notifications.providers import Delivery
from app.exceptions import AppError


async def test_save_matches_verified_email_and_favourites_are_private(db):
    service = ContactService(db)
    contact = await service.save(1, ContactInput(name='Bobby', email='BOB@example.com', is_favourite=True))
    assert contact.linked_user_id == 2
    described = await service.describe(contact)
    assert described['registration_status'] == 'registered'
    assert not described['can_invite']
    assert 'linked_user_id' not in described
    rows = await service.list(1, 1, 20, favourites_only=True)
    assert [p['id'] for p in rows['items']] == [contact.id]
    assert (await service.list(2, 1, 20, favourites_only=True))['total'] == 0
    with pytest.raises(AppError) as exc:
        await service.favourite(2, contact.id, False)
    assert exc.value.status == 404
    await service.favourite(1, contact.id, False)
    assert (await service.list(1, 1, 20, favourites_only=True))['total'] == 0


async def test_registration_later_links_after_approval_and_suspension_clears(db):
    bob = await db.get(User, 2)
    bob.status = UserStatus.PENDING_APPROVAL
    await db.commit()
    service = ContactService(db)
    contact = await service.save(1, ContactInput(name='Bob', email='bob@example.com'))
    assert contact.linked_user_id is None
    admin = User(name='Admin', email='admin@example.com', password_hash='unused', role=Role.ADMIN, status=UserStatus.ACTIVE, email_verified=True)
    db.add(admin)
    await db.commit()
    await UserService(db).transition(admin, 2, 'approve')
    assert contact.linked_user_id == 2
    assert (await service.describe(contact))['registration_status'] == 'registered'
    await UserService(db).transition(admin, 2, 'suspend')
    assert contact.linked_user_id is None
    assert (await service.describe(contact))['registration_status'] == 'not_registered'


async def test_email_updates_remove_link_and_duplicate_identifiers_rejected(db):
    service = ContactService(db)
    contact = await service.save(1, ContactInput(name='Bob', email='bob@example.com', phone='98765 43210', country_code='+91'))
    assert contact.phone == '+919876543210'
    for values in [dict(email='BOB@example.com'), dict(phone='+91-98765-43210')]:
        with pytest.raises(AppError) as exc:
            await service.save(1, ContactInput(name='Duplicate', **values))
        assert exc.value.status == 409
    await service.save(1, ContactInput(name='Someone else', email='else@example.com'), contact.id)
    assert contact.linked_user_id is None
    with pytest.raises(AppError):
        await service.save(1, ContactInput(name='Me', email='alice@example.com'))


async def test_phone_alone_does_not_link_and_conflicts_require_resolution(db):
    bob = await db.get(User, 2)
    bob.phone = '+919876543210'
    other = User(name='Other', email='other@example.com', phone='+919000000000', password_hash='unused', email_verified=True, status=UserStatus.ACTIVE)
    db.add(other)
    await db.commit()
    service = ContactService(db)
    contact = await service.save(1, ContactInput(name='Phone only', phone='9876543210', country_code='+91'))
    assert contact.linked_user_id is None
    assert (await service.describe(contact))['registration_status'] == 'email_required'
    with pytest.raises(AppError) as exc:
        await service.save(1, ContactInput(name='Conflict', email='bob@example.com', phone='+919000000000'))
    assert exc.value.status == 409


async def test_invite_requires_owner_and_explicit_call_and_has_cooldown(db):
    service = ContactService(db)
    provider = SimpleNamespace(send=AsyncMock(return_value=Delivery(status='SENT')))
    contact = await service.save(1, ContactInput(name='<Friend>', email='friend@example.com'))
    provider.send.assert_not_called()
    with pytest.raises(AppError) as exc:
        await invite_contact(db, 2, contact.id, provider)
    assert exc.value.status == 404
    await invite_contact(db, 1, contact.id, provider)
    provider.send.assert_awaited_once()
    assert '/auth/register' in provider.send.call_args.args[2]
    assert '<Friend>' not in provider.send.call_args.kwargs['html']
    assert (await db.scalar(select(NotificationLog))).notification_type == 'CONTACT_INVITATION'
    with pytest.raises(AppError) as exc:
        await invite_contact(db, 1, contact.id, provider)
    assert exc.value.status == 429
    registered = await service.save(1, ContactInput(name='Bob', email='bob@example.com'))
    with pytest.raises(AppError) as exc:
        await invite_contact(db, 1, registered.id, provider)
    assert exc.value.status == 409


def test_phone_normalization_requires_country_context():
    assert phone_key('0091 98765 43210') == '+919876543210'
    assert phone_key('09876543210', '+91') == '+919876543210'
    assert phone_key('9876543210') is None
