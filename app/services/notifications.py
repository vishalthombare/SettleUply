import logging
from sqlalchemy import select
from app.db.session import SessionLocal
from app.core.config import get_settings
from app.db.base import utcnow
from app.models import NotificationLog, UserSettings, Contact, User, GroupMember, Group, Transaction, TransactionSettlement
from app.models.enums import Channel, NotificationStatus, UserStatus
from app.notifications.providers import NoopProvider, get_email_service
from app.notifications.templates import notification_email, financial_record_email, account_approved_email

logger = logging.getLogger(__name__)


class NotificationService:
    def __init__(self, db, email=None, sms=None):
        self.db = db
        self.email = email if email is not None else get_email_service()
        self.sms = sms or NoopProvider()

    async def deliver(self, user_id, channel, recipient, kind, message, *, content=None, **references):
        channel = Channel(channel)
        email = (content or notification_email(kind=kind, message=message)) if channel == Channel.EMAIL else None
        subject = email.subject if email else 'SettleUply update'
        log = NotificationLog(user_id=user_id, channel=channel, recipient=recipient or '', notification_type=kind, subject=subject, message=message, **references)
        self.db.add(log)
        await self.db.commit()
        try:
            if email:
                result = await self.email.send(recipient or '', email.subject, email.text, html=email.html)
            else:
                result = await self.sms.send(recipient or '', subject, message)
            log.status = NotificationStatus(result.status)
            log.provider_message_id = result.provider_message_id
            log.error_message = result.error
            if log.status == NotificationStatus.SENT:
                log.sent_at = utcnow()
        except Exception:
            log.status = NotificationStatus.FAILED
            log.error_message = 'Provider delivery failed'
            logger.error('Notification delivery failed')
        await self.db.commit()
        return log

    async def account_approved(self, user_id):
        user = await self.db.get(User, user_id)
        if user is None or user.status != UserStatus.ACTIVE or not user.email_verified:
            return
        content = account_approved_email(name=user.name,
            login_url=get_settings().frontend_url.rstrip('/') + '/auth/login',
            login_otp_required=user.login_otp_required)
        return await self.deliver(user.id, 'EMAIL', user.email, 'ACCOUNT_APPROVED',
            'Your SettleUply account has been approved and is ready to use.', content=content)

    async def financial(self, user_id, kind, contact_id=None, transaction_id=None, group_id=None, email_override=None, sms_override=None, settlement_id=None):
        if kind == 'GROUP' and group_id:
            group = await self.db.get(Group, group_id)
            if group is None or group.owner_user_id != user_id:
                return
            recipients = (await self.db.scalars(select(User).join(GroupMember, GroupMember.user_id == User.id).where(GroupMember.group_id == group_id, GroupMember.is_active.is_(True), User.status == UserStatus.ACTIVE))).all()
            for member in recipients:
                preferences = await self.db.scalar(select(UserSettings).where(UserSettings.user_id == member.id))
                for channel in ['EMAIL', 'SMS']:
                    if getattr(preferences, f'{channel.lower()}_group_notifications', False):
                        await self.deliver(member.id, channel, member.email if channel == 'EMAIL' else member.phone, kind, 'A shared expense has been recorded in your SettleUply group.', group_id=group_id)
            return
        settings = await self.db.scalar(select(UserSettings).where(UserSettings.user_id == user_id))
        recipient = await self.db.get(Contact, contact_id) if contact_id else await self.db.get(User, user_id)
        if recipient is None or (contact_id and recipient.user_id != user_id):
            return
        content = None
        email_details = None
        message = 'A financial record has been updated in SettleUply. Sign in to view details.'
        if transaction_id and kind in ('TRANSACTION', 'SETTLEMENT'):
            transaction = await self.db.get(Transaction, transaction_id)
            owner = await self.db.get(User, user_id)
            if transaction is None or transaction.user_id != user_id or transaction.contact_id != contact_id:
                return
            amount, date = transaction.amount, transaction.transaction_date
            lent = transaction.transaction_type.value == 'MONEY_LENT'
            if kind == 'SETTLEMENT':
                settlement = await self.db.get(TransactionSettlement, settlement_id) if settlement_id else None
                if settlement is None or settlement.user_id != user_id or settlement.transaction_id != transaction_id:
                    return
                amount, date = settlement.amount, settlement.settlement_date
                record_type = 'Repayment received' if lent else 'Repayment sent'
                message = (f'{owner.name} recorded a repayment received from you.' if lent else
                           f'{owner.name} recorded a repayment sent to you.')
            elif transaction.transaction_type.value == 'PERSONAL_EXPENSE':
                record_type = 'Personal expense'
                message = f'{owner.name}, your personal expense has been recorded.'
            else:
                record_type = 'Money lent' if lent else 'Money borrowed'
                message = (f'{owner.name} recorded money lent to you.' if lent else
                           f'{owner.name} recorded money borrowed from you.')
            email_details = dict(name=recipient.name, message=message, record_type=record_type,
                amount=amount, currency=transaction.currency, date=date, purpose=transaction.purpose,
                recorded_by=owner.name, login_url=get_settings().frontend_url.rstrip('/') + '/auth/login')
        preference = {'TRANSACTION': 'transaction_notifications', 'SETTLEMENT': 'settlement_notifications', 'GROUP': 'group_notifications', 'REMINDER': 'due_reminders'}[kind]
        for channel, override in [('EMAIL', email_override), ('SMS', sms_override)]:
            enabled = override if override is not None else getattr(settings, f'{channel.lower()}_{preference}', False)
            if enabled:
                share = None
                if channel == 'EMAIL' and email_details:
                    if contact_id and recipient.email and recipient.is_active:
                        # Import locally: sharing also uses the notification delivery service.
                        from app.services.ledger_shares import LedgerShareService
                        sharing = LedgerShareService(self.db, email=self.email)
                        _, email = await sharing.eligible_contact(user_id, contact_id)
                        statement = await sharing.statement(user_id, contact_id, 1, 2)
                        share, link = await sharing.create_link(user_id, contact_id, email)
                        content = financial_record_email(**email_details, recent_history=statement.history.items,
                            share_url=link, share_hours=sharing.config.ledger_share_expire_hours)
                    else:
                        content = financial_record_email(**email_details)
                log = await self.deliver(user_id, channel, recipient.email if channel == 'EMAIL' else recipient.phone, kind, message, content=content if channel == 'EMAIL' else None, contact_id=contact_id, transaction_id=transaction_id, group_id=group_id)
                if share:
                    await sharing.finish_delivery(share.id, log.status)


async def financial_notification(**kwargs):
    # Called only after the financial service has committed, in a separate session.
    try:
        async with SessionLocal() as db:
            await NotificationService(db).financial(**kwargs)
    except Exception:
        logger.exception('Background notification failed; financial record remains saved')


async def account_approved_notification(user_id):
    # Approval is already committed; delivery failure must not undo account activation.
    try:
        async with SessionLocal() as db:
            await NotificationService(db).account_approved(user_id)
    except Exception:
        logger.exception('Approval email failed; account remains approved')
