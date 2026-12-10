# Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: `/users/{userId}` stores the user's verified Gmail address (`email`), display name, and avatar URL. Only the authenticated, email-verified user whose `request.auth.uid == userId` may read, create, update, or delete their own document. Blanket reads and `list` queries on `/users` are strictly denied.
2. **Master Gate on Subcollections**: `/users/{userId}/cloudSave/{saveId}` may only be accessed when the parent `/users/{userId}` document exists and its `uid` equals `request.auth.uid`, and `saveId == 'primary'`.
3. **Immutable Identity & Creation Timestamp**: `uid` and `createdAt` cannot be modified after document creation.
4. **Server Temporal Integrity**: `createdAt` (on create) and `updatedAt` (on create and update) must equal `request.time` (enforced via `serverTimestamp()`).
5. **Strict Schema & Bounds**: Every write validates exact required and allowed keys, field types, numeric ranges, and string length limits matching `firebase-blueprint.json`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated read**: `get(/users/user123)` with `auth == null`.
2. **Cross-user PII read**: `get(/users/victimUid)` signed in as `attackerUid`.
3. **Collection scraping**: `list(/users)` even when signed in.
4. **Unverified email write**: `create(/users/user123, ...)` with `email_verified == false`.
5. **Identity spoofing**: `create(/users/user123, { uid: 'otherUser', ... })` signed in as `user123`.
6. **Shadow field injection**: `create(/users/user123, { ..., isAdmin: true })` or `role: 'admin'`.
7. **Timestamp forgery**: `create(/users/user123, { ..., createdAt: Timestamp.fromDate(...) })` instead of `request.time`.
8. **Immutable field tampering**: `update(/users/user123, { createdAt: request.time })` or changing `uid`.
9. **String resource exhaustion**: `update(/users/user123, { displayName: 'x'.repeat(500) })` (> 100 chars).
10. **Invalid path ID poisoning**: `create(/users/invalid$id!, ...)` failing `^[a-zA-Z0-9_\\-]+$`.
11. **Orphaned cloudSave without parent**: `create(/users/user123/cloudSave/primary, ...)` when `/users/user123` does not exist.
12. **Arbitrary subcollection document ID**: `create(/users/user123/cloudSave/secondary, ...)` when only `primary` is permitted.
