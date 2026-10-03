# Secure email reminders and shared statements

The owner opens a person, previews the reminder, and confirms Send Reminder. The backend checks contact ownership, active state, and email validity, computes the current person/currency balances, and sends up to five share-safe activities with a fresh 48-hour link. A recipient needs no account: open link → masked email → request OTP → verify → paginated read-only statement. The owner can revoke from the person's Reminder and share history panel.

## Database and migration

Feature migration: `c37e209ad681_secure_ledger_shares.py`, following `b19a730d2f41`.

Required corrective migration: `d48f391b7a02_widen_otp_purpose.py` widens the existing OTP purpose from VARCHAR(14) to VARCHAR(20). Apply it even if the feature migration has already run; updating the purpose CHECK did not change the column width. Expected head: `d48f391b7a02`.

- Adds `ledger_shares` with BIGINT identity ID, owner/contact foreign keys, immutable-in-service recipient email snapshot, unique SHA-256 share hash, UTC expiry, active/revoked/access timestamps, delivery status, persistent OTP rate counters, and standard audit columns.
- Adds nullable `otp_verifications.ledger_share_id`, its FK/index, and `SHARED_LEDGER_ACCESS` to the existing OTP-purpose check constraint.
- No financial tables or money types change.
- New shares remain inactive until provider acceptance. Failure revokes the share. A process failure before activation leaves an inactive share.
- Downgrade refuses to discard existing shared OTP history implicitly: the old purpose constraint must validate first.

This migration has **not** been executed against production. Offline PostgreSQL SQL compilation and isolated SQLite service tests were used. PostgreSQL concurrent row-lock behavior still needs staging validation.

From `backend/`, with `.env` pointing to a **local/staging database**:

```sh
.venv/bin/alembic upgrade head
```

Restart the backend after applying migrations. Production migration execution is a deployment step for the operator.

## Configuration

Add to existing backend configuration; defaults are provided and validated:

```dotenv
LEDGER_SHARE_EXPIRE_HOURS=48
LEDGER_READ_TOKEN_EXPIRE_MINUTES=30
SHARE_OTP_EXPIRE_MINUTES=10
SHARE_OTP_MAX_ATTEMPTS=5
SHARE_OTP_RESEND_SECONDS=60
```

Existing `FRONTEND_URL`, JWT secrets, and Resend settings are reused. No new email provider or account system is needed. The existing ignored `.env` contains the sharing settings; keep credentials out of source control. `SENT` means Resend accepted the email, not guaranteed inbox delivery.

## APIs

All routes use `/api/v1` and the existing `{success, message, data}` envelope and error format.

| Method | Route | Authorization / purpose |
|---|---|---|
| GET | `/contacts/{contact_id}/reminders/preview` | Owner login; masked recipient, recipient-perspective summary, five activities |
| POST | `/contacts/{contact_id}/reminders/send` | Owner login; fresh reminder/share; no client financial/email fields |
| GET | `/contacts/{contact_id}/ledger-shares` | Owner login; paginated status/history, never raw token |
| POST | `/ledger-shares/{share_id}/revoke` | Owner login; immediately prevents subsequent access |
| POST | `/public/ledger-share/info` | `{token}`; only valid flag, masked email, expiry |
| POST | `/public/ledger-share/request-otp` | `{token}`; fixed snapshot destination; no email accepted |
| POST | `/public/ledger-share/verify-otp` | `{token, otp}`; returns separate read-only access token and expiry |
| GET | `/public/ledger-share/ledger?page=1&page_size=20` | Dedicated bearer; no owner/contact IDs accepted as scope |

Public token operations use POST bodies instead of token-bearing API URLs to avoid access-log exposure. Full history is GET-only, default 20 entries, maximum 100. Nonexistent pages return the normal 422 error. Empty statements are supported. Existing scheduled reminders and normal user routes retain their behavior; contact-level immediate sending is added to ReminderService.

## Security and financial semantics

- Share tokens use `secrets.token_urlsafe(48)`; only hashes persist. URLs are not returned in owner responses or notification logs.
- Existing OTP table, hash helper, random generation, single-use marker, and email template/provider are reused. OTP hashes include share ID as context; account and share purposes stay separate.
- The snapshot email never changes when the contact is edited. Public requests cannot choose the destination.
- OTPs expire after 10 minutes, also capped by share expiry; 5 incorrect attempts per code, 60-second resend cooldown, 10 requests/share/hour.
- Sending locks the owner and enforces one reminder/minute and 20/day across contacts, including failed sends. OTP request/verification locks the share, serializing attempts and single use.
- Read token requires distinct `ledger_share` type, `read_only` permission, share ID and `shared-ledger` audience. Normal user JWTs and raw links cannot authorize public history; shared tokens cannot authorize normal APIs.
- Read sessions expire after 30 minutes or share expiry, whichever is sooner. Each ledger request rechecks share activity, expiry, owner state and contact state. Revocation prevents all subsequent info/OTP/ledger access.
- Public output is built using dedicated allowlist schemas. No internal IDs, descriptions/private notes, payment references, group data, OTPs, sessions, or provider details are returned.
- Existing person-wise net calculations are reused and inverted for the recipient. Currencies stay separate, using Decimal/NUMERIC. Email formatting honors currency precision.
- Soft-deleted transactions are excluded. Cancelled entries remain labelled in history but contribute no outstanding amount. Netting does not imply each individual loan has been settled. Due dates describe individual outstanding loans.
- NotificationLog stores sanitized event text, delivery status and provider ID, never the OTP, link, or rendered sensitive email content. Audit columns apply to the new model; no separate event-audit system exists in this project.
- Public API responses send `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag`. Frontend includes a no-referrer meta policy.
- Public Angular service uses a dedicated HttpClient through HttpBackend, without the normal auth interceptor or cookies. Its read token is page-memory-only, cleared on session close, expiry or component destruction. No localStorage/sessionStorage persists shared access.

## Frontend and files

New public route `/share/:token` sits outside the protected shell and has no owner navigation or write controls. The public application initializer does not restore a normal user session. The page supports masked email, OTP paste, loading/error states, resend countdown, session expiry, pagination and revocation responses.

New backend files:

- `alembic/versions/c37e209ad681_secure_ledger_shares.py`
- `app/api/v1/ledger_shares.py`
- `app/schemas/shared_ledger.py`
- `app/services/ledger_shares.py`
- `app/services/otp.py`
- `tests/test_ledger_shares.py`, `tests/test_share_migration.py`
- This document

Modified backend files: configuration/security, model entities/enums/exports, main router registration and response headers, email templates, auth OTP helper calls, notification delivery, reminder service, ledger tie ordering, safe serialization, API/audit schema-count tests, README.

New frontend files:

- `src/app/core/shared-ledger.ts` (dedicated public client and response interfaces)
- `src/app/features/shared-ledger.ts` (public page)
- `src/app/shared/contact-reminder.ts` (owner preview/send/history/revoke)
- `tests/shared-ledger.test.ts`

Modified frontend files: routing, PersonPage integration, app initialization, index referrer metadata, test runner, README.

## Validation

Backend tests cover valid/missing/invalid contact email; ownership; inactive contacts; token hashing, masking and expiry; email snapshot; OTP cooldown, maximum attempts, expiry, single use and cross-share isolation; request limits; token expiry cap and permission validation; safe scope/fields and currencies; pagination/latest five; failures preserving money; expired/revoked shares; normal API write rejection; empty/cancelled/deleted records; escaped HTML and three-decimal money. Migration SQL compiles for PostgreSQL without a connection.

Frontend tests cover the public route, masked-info gate, OTP request/verification/error flow, countdown, expiry, pagination, revocation clearing, late response handling, isolated HTTP authorization, and owner confirmation/missing email. Existing authentication and financial tests remain in the suites.

```sh
# backend/
.venv/bin/python -m pytest -q
.venv/bin/python -m compileall -q app
# frontend/
npm test
npm run build
```

No real reminder or OTP emails are sent by the tests. Automated service/UI-state tests do not replace a staging browser/email smoke test.

## Deployment-only tasks and logging

1. Apply the new migration to the intended environment before starting the new backend.
2. Deploy BE and FE builds; keep `FRONTEND_URL` consistent with the public frontend origin and existing CORS/Resend setup.
3. Configure the frontend host for SPA fallback on `/share/*`, with **no caching and no access-log capture of share paths**. Disable URL capture on this route in analytics, error reporting and CDN/proxy logs. The raw link necessarily passes through the frontend host; this repository cannot enforce settings on external hosting services.
4. Do not enable HTTP request-body/Authorization logging for public APIs. Do not enable Resend click-tracking for secure links.
5. Example nginx policy (adapt to the existing host, including other access/error logs and CDN settings):

```nginx
# http context
map $request_uri $safe_request_uri {
    ~^/share/ /share/[redacted];
    default $uri;
}
log_format safe_access '$remote_addr $request_method $safe_request_uri $status';
# server context
access_log /var/log/nginx/access.log safe_access;
location /share/ {
    try_files $uri /index.html;
    add_header Cache-Control "no-store" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header X-Robots-Tag "noindex, nofollow" always;
}
```

## Manual acceptance flow

1. Sign in as an owner. Open a contact with a controlled test email and personal loans/repayments in INR and MYR.
2. Select Send Reminder. Check masked recipient, recipient-perspective outstanding, due dates and up to five activities. Cancel once: no email should be sent.
3. Confirm Send Reminder. Check toast and share history delivery/expiry. Open the received HTML email on desktop and mobile.
4. Open View Full History in an incognito browser without a SettleUply login. Confirm only masked email appears before OTP.
5. Request OTP. Confirm the code arrives at the reminder's original address; changing the contact email must not change that destination. Check resend countdown.
6. Try an incorrect code, then the valid code. Verify the two currency summaries and paginated relationship history, with no editing links or private notes.
7. In the owner browser, Revoke Access. In the recipient browser, request another history page: access must fail. Reload the original link: it must also fail.
8. Check a missing-email contact, invalid/expired links, failed provider delivery in staging, 30-minute session expiry, and an empty statement. Confirm unrelated contacts, groups and personal expenses never appear.
