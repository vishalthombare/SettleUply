# Contact identity and favourites

Apply `alembic upgrade head` before deploying this backend. Revision `f6a513dc9b24` adds contact favourites and the invitation cooldown timestamp. Existing contacts remain non-favourites and retain their records.

A contact belongs exclusively to its creator. Linking by exact, case-insensitive verified email requires an active normal-user account; it does not confer permissions or merge either account's transactions. Creating/editing a contact performs matching. Account approval/reactivation synchronises matching contacts; suspension removes links. List/detail responses recheck eligibility so old contacts also display the current status.

Phone numbers require international format or a country code. They are normalised for duplicate detection within the owner's list. Phone-only identity linking is intentionally unavailable until phone ownership verification exists. Conflicting email/phone matches require corrected details. Archived duplicates must be restored rather than recreated.

`PATCH /contacts/{id}/favourite` sets `is_favourite`. `GET /contacts?favourites_only=true` filters the list; favourites sort first. These endpoints use central personal-user RBAC and contact ownership checks.

`POST /contacts/{id}/invite` sends an invitation only on explicit user action. Registered contacts, archived contacts and contacts without email cannot be invited. Attempts are limited to once per contact per 24 hours and 20 contacts per sender per day, including failed deliveries. Notification history records the result. The email contains a normal registration link and no private ledger data.

Contact responses expose `registration_status` and `can_invite`; they do not expose the matched user's ID or profile. Status values: `registered`, `not_registered`, `email_required`, `check_details`.
