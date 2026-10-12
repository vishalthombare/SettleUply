from datetime import timedelta
from sqlalchemy import select, func
from app.models import User, Contact
from app.db.base import utcnow
from app.core.security import aware
from app.core.config import get_settings
from app.exceptions import AppError
from app.notifications.templates import contact_invitation_email
from app.services.catalogs import ContactService
from app.services.notifications import NotificationService


async def invite_contact(db, owner_id, contact_id, email_provider=None):
    # Serialise per sender; reserve the cooldown before external delivery.
    owner = await db.scalar(select(User).where(User.id == owner_id).with_for_update())
    contact = await ContactService(db).owned(Contact, contact_id, owner_id, lock=True)
    description = await ContactService(db).describe(contact)
    if not description['can_invite']:
        raise AppError(409, 'This contact cannot be invited. Check their email and registration status.')
    if contact.last_invited_at and aware(contact.last_invited_at) > utcnow() - timedelta(hours=24):
        raise AppError(429, 'An invitation was already attempted today. Try again after 24 hours.')
    daily = await db.scalar(select(func.count()).select_from(Contact).where(Contact.user_id == owner_id,
        Contact.last_invited_at > utcnow() - timedelta(days=1)))
    if daily >= 20:
        raise AppError(429, 'Daily invitation limit reached. Please try again tomorrow.')
    contact.last_invited_at = utcnow()
    await db.commit()
    content = contact_invitation_email(name=contact.name, sender=owner.name,
        register_url=get_settings().frontend_url.rstrip('/') + '/auth/register')
    log = await NotificationService(db, email=email_provider).deliver(owner_id, 'EMAIL', contact.email,
        'CONTACT_INVITATION', 'Invitation to join SettleUply.', content=content, contact_id=contact.id)
    if log.status.value != 'SENT':
        raise AppError(503, 'The invitation could not be sent. Please check notification history.')
    return {'message': 'Invitation sent'}
