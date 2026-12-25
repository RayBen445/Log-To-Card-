import test from 'node:test';
import assert from 'node:assert/strict';
import { formatUserFacingAuthError } from '../src/utils/authValidation';

test('translates popup-closed-by-user by code without exposing Firebase internals', () => {
  const err = Object.assign(new Error('Firebase: Error (auth/popup-closed-by-user).'), {
    code: 'auth/popup-closed-by-user',
  });
  const result = formatUserFacingAuthError(err);
  assert.equal(result.isCancellation, true);
  assert.ok(!/firebase|auth\//i.test(result.message));
});

test('translates raw Firebase error message even when code property is missing', () => {
  const err = new Error('Firebase: Error (auth/popup-closed-by-user).');
  const result = formatUserFacingAuthError(err);
  assert.equal(result.isCancellation, true);
  assert.ok(!/firebase|auth\//i.test(result.message));
});

test('translates popup-blocked, unauthorized-domain, and unknown Firebase codes safely', () => {
  const blocked = formatUserFacingAuthError({ code: 'auth/popup-blocked', message: 'Firebase: Error (auth/popup-blocked).' });
  assert.equal(blocked.isCancellation, false);
  assert.ok(!/firebase|auth\//i.test(blocked.message));

  const domain = formatUserFacingAuthError(new Error('Firebase: Error (auth/unauthorized-domain).'));
  assert.equal(domain.isCancellation, false);
  assert.ok(!/firebase|auth\//i.test(domain.message));

  const unknown = formatUserFacingAuthError(
    new Error('Firebase: Error (auth/internal-error).'),
    'Sign-in failed. Please try again.'
  );
  assert.equal(unknown.message, 'Sign-in failed. Please try again.');
});
