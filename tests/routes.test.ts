import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePathname } from '../src/types/routes.ts';

test('changelog root resolves to the release index', () => {
  assert.deepEqual(parsePathname('/changelog'), {
    page: 'changelog',
    docSection: 'docs',
    clipQuery: undefined,
  });
});

test('versioned changelog paths resolve to their release detail', () => {
  assert.equal(parsePathname('/changelog/v2.10').changelogVersion, 'v2.10');
  assert.equal(parsePathname('/changelog/v2.10').page, 'changelog');
});

test('changelog detail paths tolerate trailing slashes and reject malformed versions', () => {
  assert.equal(parsePathname('/changelog/v2.10/').changelogVersion, 'v2.10');
  assert.equal(parsePathname('/changelog/v2.10/extra').page, 'home');
});

test('scratch card routes resolve publicly both for studio and direct id links', () => {
  assert.equal(parsePathname('/scratch').page, 'scratch');
  assert.equal(parsePathname('/scratch').scratchCardId, undefined);
  assert.equal(parsePathname('/scratch/scr_abc123').page, 'scratch');
  assert.equal(parsePathname('/scratch/scr_abc123/').scratchCardId, 'scr_abc123');
});

