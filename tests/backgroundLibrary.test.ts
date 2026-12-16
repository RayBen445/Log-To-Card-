import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_BACKGROUND_CATEGORY_LENGTH,
  normalizeBackgroundCategory,
  parseBackgroundCategory,
  UNCATEGORIZED_BACKGROUND_CATEGORY,
} from '../server/backgroundLibrary.ts';

test('background categories are trimmed, whitespace-normalized, and validated', () => {
  assert.equal(parseBackgroundCategory('  Nature   &   skies  '), 'Nature & skies');
  assert.equal(parseBackgroundCategory(''), UNCATEGORIZED_BACKGROUND_CATEGORY);
  assert.equal(parseBackgroundCategory('x'.repeat(MAX_BACKGROUND_CATEGORY_LENGTH)), 'x'.repeat(MAX_BACKGROUND_CATEGORY_LENGTH));
  assert.equal(parseBackgroundCategory('x'.repeat(MAX_BACKGROUND_CATEGORY_LENGTH + 1)), null);
  assert.equal(parseBackgroundCategory('invalid\u0000category'), null);
  assert.equal(parseBackgroundCategory(undefined), null);
});

test('legacy or invalid background categories normalize to Uncategorized', () => {
  assert.equal(normalizeBackgroundCategory(undefined), UNCATEGORIZED_BACKGROUND_CATEGORY);
  assert.equal(normalizeBackgroundCategory(null), UNCATEGORIZED_BACKGROUND_CATEGORY);
  assert.equal(normalizeBackgroundCategory('x'.repeat(MAX_BACKGROUND_CATEGORY_LENGTH + 1)), UNCATEGORIZED_BACKGROUND_CATEGORY);
  assert.equal(normalizeBackgroundCategory(' Landscapes '), 'Landscapes');
});
