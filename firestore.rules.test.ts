/**
 * LogToCard Security Rules Verification Matrix
 * Verifies Dirty Dozen payloads against firestore.rules invariants.
 */

export const DIRTY_DOZEN_CASES = [
  {
    name: 'Unauthenticated read/write to saved card',
    expected: 'PERMISSION_DENIED',
    reason: 'isVerifiedUser() requires request.auth != null and email_verified == true',
  },
  {
    name: 'Unverified email user attempting write',
    expected: 'PERMISSION_DENIED',
    reason: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    name: 'Cross-user read or list on /users/{otherUid}/cards',
    expected: 'PERMISSION_DENIED',
    reason: 'isOwner(userId) enforces request.auth.uid == userId and resource.data.ownerId == request.auth.uid',
  },
  {
    name: 'Identity spoofing with mismatched ownerId',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidSavedCard enforces data.ownerId == userId && data.ownerId == request.auth.uid',
  },
  {
    name: 'Shadow field injection (e.g., isAdmin: true)',
    expected: 'PERMISSION_DENIED',
    reason: 'data.keys().hasOnly(...) rejects unallowed keys',
  },
  {
    name: 'Oversized quote (> 260 chars)',
    expected: 'PERMISSION_DENIED',
    reason: 'data.quote.size() <= 260 blocks oversized strings',
  },
  {
    name: 'Invalid card theme enum',
    expected: 'PERMISSION_DENIED',
    reason: 'data.theme in [...] restricts allowed theme identifiers',
  },
  {
    name: 'Invalid document ID (> 128 chars or special characters)',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId(cardId) enforces length <= 128 and ^[a-zA-Z0-9_\\-]+$',
  },
  {
    name: 'Client-forged createdAt timestamp',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().createdAt == request.time enforces server timestamp',
  },
  {
    name: 'Mutating immutable ownerId or createdAt on update',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().ownerId == existing().ownerId && affectedKeys().hasOnly(...) blocks immutable changes',
  },
  {
    name: 'Cross-user PII read on /users/{otherUid}/private/info',
    expected: 'PERMISSION_DENIED',
    reason: 'isOwner(userId) strictly isolates private info documents',
  },
  {
    name: 'Read/write to unlisted collection path',
    expected: 'PERMISSION_DENIED',
    reason: 'Global catch-all match /{document=**} { allow read, write: if false; } denies by default',
  },
];
