# LogToCard Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}`, `/users/{userId}/private/{docId}`, and `/users/{userId}/cards/{cardId}` is strictly owned by `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. A `SavedCard` cannot exist without a valid parent `UserWorkspace` document (`/users/{userId}`) or without matching `ownerId == request.auth.uid`.
3. `createdAt` and `ownerId` are immutable once written; `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
4. Document IDs (`userId`, `cardId`, `docId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. `SavedCard.quote` must be `1..260` characters, `author` `0..48` characters, `theme` in the 16 defined Studio theme identifiers, `font` in the 9 defined Studio font identifiers, and `aspectRatio` in `['1:1', '16:9', '4:5', '9:16', 'custom']`.
6. PII (`email`, `displayName`) is isolated in `/users/{userId}/private/info` and readable only by `userId`.

## 2. Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/{uid}/cards/{cardId}`.
2. Authenticated user with `email_verified: false` attempting write to `/users/{uid}/cards/{cardId}`.
3. Cross-user read/list/write: User A reading or writing `/users/{userB}/cards/{cardId}`.
4. Identity spoofing: User A creating `/users/{userA}/cards/{cardId}` with `ownerId: userB`.
5. Shadow field injection: Creating a `SavedCard` with extra field `isAdmin: true` or `role: "pro"`.
6. Oversized quote poisoning: Creating a `SavedCard` with `quote.size() > 260`.
7. Invalid enum value: Creating a `SavedCard` with `theme: "neon-rainbow"`.
8. Document ID poisoning: Creating `/users/{uid}/cards/../../other` or an ID > 128 chars.
9. Timestamp tampering: Creating or updating a document with client-forged `createdAt` != `request.time`.
10. Immutable field mutation: Updating `ownerId` or `createdAt` on an existing `SavedCard`.
11. Cross-user PII read: User A reading `/users/{userB}/private/info`.
12. Unscoped wildcard read/write on `/test/connection` or any unmatched collection path.
