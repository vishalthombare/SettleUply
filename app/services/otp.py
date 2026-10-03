"""Shared code generation and verification primitives for account and ledger OTPs."""
import hmac
import secrets
from app.core.security import otp_hash


def generate_code():
    return f'{secrets.randbelow(1000000):06d}'


def matches_code(row, code, context=None):
    return hmac.compare_digest(row.otp_hash, otp_hash(row.email, context or row.purpose.value, code))
