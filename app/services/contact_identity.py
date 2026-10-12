"""Identity matching never grants access to another user's financial records."""
import re
from sqlalchemy import select, func, update
from app.models import User, Contact
from app.models.enums import Role, UserStatus
from app.exceptions import AppError


def phone_key(phone, country=None):
    if not phone:
        return None
    raw = re.sub(r'[\s().-]', '', phone)
    if raw.startswith('00'):
        raw = '+' + raw[2:]
    if not raw.startswith('+'):
        if not country:
            return None
        raw = '+' + country.lstrip('+') + raw.lstrip('0')
    if not re.fullmatch(r'\+[1-9]\d{6,14}', raw):
        raise AppError(422, 'Enter a valid phone number with its country code')
    return raw


async def match_contact(db, owner_id, email, phone=None):
    # Only verified email can establish identity: phone ownership is not verified yet.
    user = None
    if email:
        user = await db.scalar(select(User).where(func.lower(User.email) == email.strip().lower(),
            User.email_verified.is_(True), User.status == UserStatus.ACTIVE, User.role == Role.USER))
    if user and user.id == owner_id:
        raise AppError(422, 'You cannot add yourself as a contact')
    if user and phone:
        normalized = User.phone
        for char in [' ', '-', '(', ')', '.']:
            normalized = func.replace(normalized, char, '')
        others = await db.scalar(select(User.id).where(normalized == phone, User.id != user.id,
            User.email_verified.is_(True), User.status == UserStatus.ACTIVE))
        if others:
            raise AppError(409, 'Email and phone match different accounts. Check the contact details.')
    return user


async def sync_registered_contacts(db, user):
    # Called when an account is approved or its eligibility changes.
    await db.execute(update(Contact).where(Contact.linked_user_id == user.id).values(linked_user_id=None))
    if user.email_verified and user.status == UserStatus.ACTIVE and user.role == Role.USER:
        contacts = (await db.scalars(select(Contact).where(func.lower(Contact.email) == user.email.lower(), Contact.user_id != user.id))).all()
        for contact in contacts:
            try:
                match = await match_contact(db, contact.user_id, contact.email, phone_key(contact.phone, contact.country_code))
                contact.linked_user_id = match.id if match else None
            except AppError:
                contact.linked_user_id = None
