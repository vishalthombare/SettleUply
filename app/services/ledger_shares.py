import secrets
from datetime import timedelta
from sqlalchemy import select, func, update
from pydantic import TypeAdapter, EmailStr, ValidationError
from app.models import LedgerShare, OTPVerification, User, Contact, Transaction, TransactionSettlement
from app.models.enums import OTPPurpose, UserStatus, NotificationStatus, TransactionType
from app.core.config import get_settings
from app.core.security import token_hash, otp_hash, aware, ledger_read_token
from app.db.base import utcnow
from app.exceptions import AppError
from app.repositories.base import Repository
from app.services.balances import BalanceCalculationService
from app.services.ledger import LedgerService
from app.services.notifications import NotificationService
from app.services.otp import generate_code, matches_code
from app.schemas.shared_ledger import PublicLedger, PublicHistory, PublicEntry, ShareInfo
from app.notifications.templates import shared_reminder_email, otp_email


def masked_email(email):
    local, domain = email.rsplit('@', 1)
    return local[:min(2, max(1, len(local) - 1))] + '***@' + domain


class LedgerShareService(Repository):
    def __init__(self, db, email=None):
        super().__init__(db)
        self.config = get_settings()
        self.notifications = NotificationService(db, email=email)

    async def eligible_contact(self, owner_id, contact_id):
        contact = await self.owned(Contact, contact_id, owner_id)
        if not contact.is_active:
            raise AppError(409, 'This contact is archived')
        if not contact.email:
            raise AppError(422, 'This contact does not have an email address. Add an email address before sending a reminder.')
        try:
            email = str(TypeAdapter(EmailStr).validate_python(contact.email))
        except ValidationError:
            raise AppError(422, 'Add a valid email address to this contact before sending a reminder.')
        return contact, email

    async def statement(self, owner_id, contact_id, page=1, page_size=20):
        contact = await self.owned(Contact, contact_id, owner_id)
        owner = await self.db.get(User, owner_id)
        balance = BalanceCalculationService(self.db)
        totals = await balance.totals(owner_id, contact_id)
        outstanding = balance.outstanding_query(owner_id).where(Transaction.contact_id == contact_id).subquery()
        due_dates = dict((await self.db.execute(select(outstanding.c.currency, func.min(outstanding.c.due_date)).where(
            outstanding.c.outstanding > 0, outstanding.c.due_date.is_not(None),
            outstanding.c.transaction_type != TransactionType.PERSONAL_EXPENSE,
        ).group_by(outstanding.c.currency))).all())
        history = await LedgerService(self.db).activity(owner_id, page, page_size, contact_id)
        if page > max(1, history['total_pages']):
            raise AppError(422, 'This history page does not exist')
        ids = {i['transaction_id'] for i in history['items']}
        loans = {t.id: t for t in (await self.db.scalars(select(Transaction).where(Transaction.id.in_(ids), Transaction.user_id == owner_id, Transaction.contact_id == contact_id))).all()}
        entries = []
        for item in history['items']:
            loan = loans[item['transaction_id']]
            if loan.transaction_type == TransactionType.PERSONAL_EXPENSE:
                continue
            received = loan.transaction_type == TransactionType.MONEY_LENT
            settlement = item['kind'] == 'SETTLEMENT'
            label = ('Payment made' if received else 'Repayment received') if settlement else ('Money received' if received else 'Money given')
            details = await balance.describe(loan)
            entries.append(PublicEntry(date=item['date'], kind=label, purpose=item['title'], amount=item['amount'], currency=item['currency'], status=item['status'],
                                       due_date=None if settlement else loan.due_date,
                                       remaining_amount=None if settlement else details['outstanding_amount']))
        return PublicLedger(sender_name=owner.name, recipient_name=contact.name,
                            receivables=totals['payables'], payables=totals['receivables'], due_dates=due_dates,
                            history=PublicHistory(items=entries, page=page, page_size=page_size,
                                                  total=history['total'], total_pages=history['total_pages']))

    async def preview(self, owner_id, contact_id):
        _, email = await self.eligible_contact(owner_id, contact_id)
        statement = await self.statement(owner_id, contact_id, 1, 5)
        return dict(recipient=masked_email(email), expires_hours=self.config.ledger_share_expire_hours,
                    statement=statement.model_dump(mode='json'))

    async def send(self, owner_id, contact_id):
        # Serialize sends per owner across contacts; limits include failed deliveries.
        await self.db.scalar(select(User).where(User.id == owner_id).with_for_update())
        contact, email = await self.eligible_contact(owner_id, contact_id)
        recent = await self.db.scalar(select(func.count()).select_from(LedgerShare).where(
            LedgerShare.owner_user_id == owner_id, LedgerShare.created_at > utcnow() - timedelta(seconds=60)))
        daily = await self.db.scalar(select(func.count()).select_from(LedgerShare).where(
            LedgerShare.owner_user_id == owner_id, LedgerShare.created_at > utcnow() - timedelta(days=1)))
        if recent or daily >= 20:
            raise AppError(429, 'Please wait before sending another reminder (one per minute, up to 20 per day).')
        statement = await self.statement(owner_id, contact_id, 1, 5)
        share, link = await self.create_link(owner_id, contact_id, email)
        content = shared_reminder_email(statement=statement, link=link, hours=self.config.ledger_share_expire_hours)
        log = await self.notifications.deliver(owner_id, 'EMAIL', email, 'PAYMENT_REMINDER',
                                               'Secure contact statement reminder. Link omitted for privacy.', content=content, contact_id=contact_id)
        await self.finish_delivery(share.id, log.status)
        if log.status != NotificationStatus.SENT:
            raise AppError(503, 'The reminder email could not be sent. Please try again later.')
        return self.owner_view(share)

    async def create_link(self, owner_id, contact_id, email):
        raw = secrets.token_urlsafe(48)
        share = LedgerShare(owner_user_id=owner_id, contact_id=contact_id, recipient_email=email,
                            share_token_hash=token_hash(raw), expires_at=utcnow() + timedelta(hours=self.config.ledger_share_expire_hours), is_active=False)
        self.db.add(share)
        await self.db.commit()
        return share, f'{self.config.frontend_url.rstrip("/")}/share/{raw}'

    async def finish_delivery(self, share_id, status):
        # Re-lock after external I/O; never reactivate a concurrently revoked share.
        share = await self.db.scalar(select(LedgerShare).where(LedgerShare.id == share_id).with_for_update().execution_options(populate_existing=True))
        share.delivery_status = status.value
        if status == NotificationStatus.SENT and share.revoked_at is None:
            share.is_active = True
        else:
            share.is_active = False
            share.revoked_at = share.revoked_at or utcnow()
        await self.db.commit()

    async def validate(self, *, raw=None, share_id=None, lock=False):
        query = select(LedgerShare)
        query = query.where(LedgerShare.share_token_hash == token_hash(raw)) if raw is not None else query.where(LedgerShare.id == share_id)
        if lock:
            query = query.with_for_update()
        share = await self.db.scalar(query.execution_options(populate_existing=True))
        if share is None:
            raise AppError(404, 'This statement link is invalid')
        if share.revoked_at or not share.is_active:
            raise AppError(410, 'This statement link has been revoked or is unavailable')
        if aware(share.expires_at) <= utcnow():
            raise AppError(410, 'This statement link has expired. Ask the sender for a new reminder.')
        owner = await self.db.get(User, share.owner_user_id)
        contact = await self.db.get(Contact, share.contact_id)
        if not owner or owner.status != UserStatus.ACTIVE or not contact or not contact.is_active or contact.user_id != owner.id:
            raise AppError(410, 'This statement is no longer available')
        return share

    async def info(self, raw):
        share = await self.validate(raw=raw)
        return ShareInfo(recipient=masked_email(share.recipient_email), expires_at=share.expires_at).model_dump(mode='json')

    async def request_otp(self, raw):
        share = await self.validate(raw=raw, lock=True)
        now = utcnow()
        latest = await self.db.scalar(select(OTPVerification).where(OTPVerification.ledger_share_id == share.id).order_by(OTPVerification.id.desc()).limit(1))
        if latest and aware(latest.created_at) + timedelta(seconds=self.config.share_otp_resend_seconds) > now:
            raise AppError(429, 'Please wait before requesting another code')
        if share.otp_window_at is None or aware(share.otp_window_at) + timedelta(hours=1) <= now:
            share.otp_window_at, share.otp_request_count = now, 0
        if share.otp_request_count >= 10:
            raise AppError(429, 'Too many code requests. Please try again in an hour.')
        share.otp_request_count += 1
        await self.db.execute(update(OTPVerification).where(OTPVerification.ledger_share_id == share.id, OTPVerification.verified_at.is_(None)).values(verified_at=now))
        code = generate_code()
        context = f'{OTPPurpose.SHARED_LEDGER_ACCESS.value}:{share.id}'
        row = OTPVerification(email=share.recipient_email, purpose=OTPPurpose.SHARED_LEDGER_ACCESS,
                              ledger_share_id=share.id, otp_hash=otp_hash(share.recipient_email, context, code),
                              expires_at=min(aware(share.expires_at), now + timedelta(minutes=self.config.share_otp_expire_minutes)))
        self.db.add(row)
        await self.db.commit()
        content = otp_email(name='', code=code, purpose=OTPPurpose.SHARED_LEDGER_ACCESS, expires_minutes=self.config.share_otp_expire_minutes)
        log = await self.notifications.deliver(share.owner_user_id, 'EMAIL', share.recipient_email, 'SHARED_LEDGER_OTP',
                                               'Statement verification code requested. Code omitted for privacy.', content=content, contact_id=share.contact_id)
        if log.status != NotificationStatus.SENT:
            row.verified_at = utcnow()
            await self.db.commit()
            raise AppError(503, 'The verification email could not be sent. Please wait and try again.')
        return dict(recipient=masked_email(share.recipient_email), resend_after=self.config.share_otp_resend_seconds,
                    expires_in=max(0, int((aware(row.expires_at) - utcnow()).total_seconds())))

    async def verify(self, raw, code):
        share = await self.validate(raw=raw, lock=True)
        row = await self.db.scalar(select(OTPVerification).where(OTPVerification.ledger_share_id == share.id,
            OTPVerification.purpose == OTPPurpose.SHARED_LEDGER_ACCESS).order_by(OTPVerification.id.desc()).limit(1).with_for_update())
        if row is None or row.verified_at or aware(row.expires_at) <= utcnow():
            raise AppError(400, 'This code is expired or already used. Request a new code.')
        if row.attempt_count >= self.config.share_otp_max_attempts:
            raise AppError(429, 'Too many incorrect codes. Request a new code after the cooldown.')
        row.attempt_count += 1
        if not matches_code(row, code, f'{OTPPurpose.SHARED_LEDGER_ACCESS.value}:{share.id}'):
            await self.db.commit()
            remaining = self.config.share_otp_max_attempts - row.attempt_count
            raise AppError(400, f'Incorrect verification code. {remaining} attempts remaining.')
        row.verified_at = utcnow()
        token, expires = ledger_read_token(share.id, share.expires_at)
        await self.db.commit()
        return dict(access_token=token, expires_at=expires)

    @staticmethod
    def owner_view(share):
        status = 'REVOKED' if share.revoked_at else 'EXPIRED' if aware(share.expires_at) <= utcnow() else 'ACTIVE' if share.is_active else 'PENDING'
        return dict(id=share.id, recipient=masked_email(share.recipient_email), created_at=share.created_at,
                    expires_at=share.expires_at, status=status, delivery_status=share.delivery_status)

    async def history(self, owner_id, contact_id, page, page_size):
        await self.owned(Contact, contact_id, owner_id)
        result = await self.page(select(LedgerShare).where(LedgerShare.owner_user_id == owner_id, LedgerShare.contact_id == contact_id).order_by(LedgerShare.id.desc()), page, page_size)
        result['items'] = [self.owner_view(s) for s in result['items']]
        return result

    async def revoke(self, owner_id, share_id):
        share = await self.db.scalar(select(LedgerShare).where(LedgerShare.id == share_id, LedgerShare.owner_user_id == owner_id).with_for_update())
        if share is None:
            raise AppError(404, 'Statement share not found')
        share.is_active = False
        share.revoked_at = share.revoked_at or utcnow()
        await self.db.commit()
        return self.owner_view(share)
