from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, Field, ConfigDict
from app.schemas.inputs import Input


class ShareLinkInput(Input):
    token: str = Field(min_length=64, max_length=64, pattern=r'^[A-Za-z0-9_-]+$')


class ShareVerifyInput(ShareLinkInput):
    otp: str = Field(pattern=r'^\d{6}$')


class PublicEntry(BaseModel):
    model_config = ConfigDict(extra='forbid')
    date: date
    kind: str
    purpose: str
    amount: Decimal
    currency: str
    status: str
    due_date: date | None = None
    remaining_amount: Decimal | None = None


class PublicHistory(BaseModel):
    items: list[PublicEntry]
    page: int
    page_size: int
    total: int
    total_pages: int


class PublicLedger(BaseModel):
    model_config = ConfigDict(extra='forbid')
    sender_name: str
    recipient_name: str
    receivables: dict[str, Decimal]
    payables: dict[str, Decimal]
    due_dates: dict[str, date] = Field(default_factory=dict)
    history: PublicHistory


class ShareInfo(BaseModel):
    valid: bool = True
    recipient: str
    expires_at: datetime
