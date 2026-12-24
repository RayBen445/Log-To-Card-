import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import {
  formatCreditAmount,
  formatCreditLabel,
  roundCreditAmount,
} from '../src/types/credits.ts';
import { parsePathname } from '../src/types/routes.ts';

interface TestClient {
  close: () => Promise<void>;
  request: <T = Record<string, unknown>>(
    method: string,
    urlPath: string,
    options?: { token?: string; body?: unknown }
  ) => Promise<{ status: number; data: T }>;
}

async function createTestServer(): Promise<{
  client: TestClient;
  cleanup: () => Promise<void>;
}> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-fractional-'));
  const storePath = path.join(tempDir, 'store.json');
  const app = createApiApp({ storePath, disableR2: true });
  const server = http.createServer(app);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to start test HTTP server.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const client: TestClient = {
    async close() {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      );
    },
    async request<T = Record<string, unknown>>(
      method: string,
      urlPath: string,
      options?: { token?: string; body?: unknown }
    ) {
      const headers: Record<string, string> = {};
      if (options?.token) headers.Authorization = `Bearer ${options.token}`;
      if (options?.body !== undefined) headers['Content-Type'] = 'application/json';
      const response = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: options?.body === undefined ? undefined : JSON.stringify(options.body),
      });
      const text = await response.text();
      return {
        status: response.status,
        data: text ? (JSON.parse(text) as T) : ({} as T),
      };
    },
  };

  return {
    client,
    async cleanup() {
      await client.close();
      await fs.rm(tempDir, { recursive: true, force: true });
    },
  };
}

async function signup(
  client: TestClient,
  input: { username: string; email: string }
) {
  const res = await client.request<{
    token: string;
    user: { id: string; username: string };
    error?: string;
  }>('POST', '/api/auth/signup', {
    body: {
      username: input.username,
      fullName: input.username,
      email: input.email,
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptedLegalDocuments: true,
    },
  });
  assert.equal(res.status, 201, res.data.error);
  return res.data;
}

test('fractional credit helpers and scratch route preserve 0.50 precision', () => {
  assert.equal(roundCreditAmount(0.1 + 0.2), 0.3);
  assert.equal(formatCreditAmount(30), '30');
  assert.equal(formatCreditAmount(30.5), '30.50');
  assert.equal(formatCreditLabel(0.5), '0.50 credits');
  assert.equal(formatCreditLabel(1), '1 credit');
  assert.equal(formatCreditLabel(25), '25 credits');

  const route = parsePathname('/scratch', '?redeemCode=HALF50&reward=0.50');
  assert.equal(route.page, 'scratch');
  assert.equal(route.scratchRedeemCode, 'HALF50');
  assert.equal(route.scratchRedeemReward, 0.5);
});

test('fractional 0.50 redeem codes, voucher redeemMeta, and single/all-user drops work end-to-end', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signup(client, {
      username: 'voucher_owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const alice = await signup(client, {
      username: 'alice_half',
      email: 'alice@example.com',
    });
    const bob = await signup(client, {
      username: 'bob_half',
      email: 'bob@example.com',
    });

    // 1. Create two 0.50 credit redeem codes
    const code1Res = await client.request<{
      codes: Array<{ id: string; code: string; creditReward: number }>;
      error?: string;
    }>('POST', '/api/owner/redeem-codes', {
      token: owner.token,
      body: {
        code: 'HALF50',
        creditReward: 0.5,
        maxUses: 5,
        maxUsesPerUser: 1,
        isPublic: false,
      },
    });
    assert.equal(code1Res.status, 201, code1Res.data.error);
    assert.equal(code1Res.data.codes[0].creditReward, 0.5);

    const code2Res = await client.request<{
      codes: Array<{ id: string; code: string; creditReward: number }>;
      error?: string;
    }>('POST', '/api/owner/redeem-codes', {
      token: owner.token,
      body: {
        code: 'HALF50B',
        creditReward: 0.5,
        maxUses: 5,
        maxUsesPerUser: 1,
        isPublic: false,
      },
    });
    assert.equal(code2Res.status, 201, code2Res.data.error);

    // 2. Attach HALF50 to a scratch card and verify public redeemMeta
    const scratchRes = await client.request<{
      scratchCard: {
        id: string;
        redeemCode?: string;
        redeemMeta?: {
          creditReward: number;
          active: boolean;
          remainingUses: number | null;
          expiresAtMs: number | null;
        };
      };
      error?: string;
    }>('POST', '/api/scratch', {
      token: owner.token,
      body: {
        coverPrompt: 'Scratch for a tiny drop',
        revealMessage: 'Enjoy half a credit!',
        redeemCode: 'HALF50',
        visibility: 'public',
      },
    });
    assert.equal(scratchRes.status, 201, scratchRes.data.error);
    const scratchId = scratchRes.data.scratchCard.id;

    const getScratchRes = await client.request<{
      scratchCard: {
        redeemCode?: string;
        redeemMeta?: {
          creditReward: number;
          active: boolean;
          remainingUses: number | null;
          expiresAtMs: number | null;
        };
      };
    }>('GET', `/api/scratch/${encodeURIComponent(scratchId)}`);
    assert.equal(getScratchRes.status, 200);
    assert.equal(getScratchRes.data.scratchCard.redeemCode, 'HALF50');
    assert.deepEqual(getScratchRes.data.scratchCard.redeemMeta, {
      creditReward: 0.5,
      active: true,
      remainingUses: 5,
      expiresAtMs: null,
    });

    // 3. Redeem HALF50 (30 -> 30.50), verify idempotency, then HALF50B (30.50 -> 31)
    const redeem1 = await client.request<{
      creditsAwarded: number;
      summary: { balance: number; buckets: { redeemed: number } };
      error?: string;
    }>('POST', '/api/credits/redeem', {
      token: alice.token,
      body: { code: 'HALF50', idempotencyKey: 'alice_half_1' },
    });
    assert.equal(redeem1.status, 200, redeem1.data.error);
    assert.equal(redeem1.data.creditsAwarded, 0.5);
    assert.equal(redeem1.data.summary.balance, 30.5);
    assert.equal(redeem1.data.summary.buckets.redeemed, 0.5);

    const redeem1Dup = await client.request<{
      deduplicated: boolean;
      summary: { balance: number };
    }>('POST', '/api/credits/redeem', {
      token: alice.token,
      body: { code: 'HALF50', idempotencyKey: 'alice_half_1' },
    });
    assert.equal(redeem1Dup.status, 200);
    assert.equal(redeem1Dup.data.deduplicated, true);
    assert.equal(redeem1Dup.data.summary.balance, 30.5);

    const redeem2 = await client.request<{
      summary: { balance: number; buckets: { redeemed: number } };
    }>('POST', '/api/credits/redeem', {
      token: alice.token,
      body: { code: 'HALF50B', idempotencyKey: 'alice_half_2' },
    });
    assert.equal(redeem2.status, 200);
    assert.equal(redeem2.data.summary.balance, 31);
    assert.equal(redeem2.data.summary.buckets.redeemed, 1);

    // 4. Single-user fractional adjust (+0.50 and -0.25)
    const addHalf = await client.request<{
      target: string;
      balance: number;
      error?: string;
    }>('POST', '/api/owner/credits/adjust', {
      token: owner.token,
      body: {
        target: 'user',
        username: bob.user.username,
        delta: 0.5,
        reason: 'Funny half drop',
      },
    });
    assert.equal(addHalf.status, 200, addHalf.data.error);
    assert.equal(addHalf.data.balance, 30.5);

    const subQuarter = await client.request<{
      balance: number;
      error?: string;
    }>('POST', '/api/owner/credits/adjust', {
      token: owner.token,
      body: {
        target: 'user',
        username: bob.user.username,
        delta: -0.25,
        reason: 'Quarter trim',
      },
    });
    assert.equal(subQuarter.status, 200, subQuarter.data.error);
    assert.equal(subQuarter.data.balance, 30.25);

    // 5. Non-owner cannot trigger all-users drop
    const forbiddenDrop = await client.request<{ error?: string }>(
      'POST',
      '/api/owner/credits/adjust',
      {
        token: alice.token,
        body: { target: 'all', delta: 0.5, reason: 'Sneaky drop' },
      }
    );
    assert.equal(forbiddenDrop.status, 403);

    // 6. Owner drops +0.50 to all users
    const allDrop = await client.request<{
      target: string;
      affectedUsers: number;
      skippedUsers: number;
      delta: number;
      error?: string;
    }>('POST', '/api/owner/credits/adjust', {
      token: owner.token,
      body: { target: 'all', delta: 0.5, reason: 'Surprise 0.50 drop for everyone!' },
    });
    assert.equal(allDrop.status, 200, allDrop.data.error);
    assert.equal(allDrop.data.target, 'all');
    assert.equal(allDrop.data.delta, 0.5);
    assert.equal(allDrop.data.affectedUsers, 3); // owner, alice, bob (official system excluded)
    assert.equal(allDrop.data.skippedUsers, 0);

    const aliceAfter = await client.request<{ balance: number }>('GET', '/api/credits/summary', {
      token: alice.token,
    });
    const bobAfter = await client.request<{ balance: number }>('GET', '/api/credits/summary', {
      token: bob.token,
    });
    assert.equal(aliceAfter.data.balance, 31.5);
    assert.equal(bobAfter.data.balance, 30.75);

    // 7. Negative all-user delta skips users whose balance would go below 0
    const bobZero = await client.request<{ balance: number }>(
      'POST',
      '/api/owner/credits/adjust',
      {
        token: owner.token,
        body: {
          target: 'user',
          username: bob.user.username,
          delta: -30.75,
          reason: 'Zero out for test',
        },
      }
    );
    assert.equal(bobZero.status, 200);
    assert.equal(bobZero.data.balance, 0);

    const negativeAll = await client.request<{
      affectedUsers: number;
      skippedUsers: number;
    }>('POST', '/api/owner/credits/adjust', {
      token: owner.token,
      body: { target: 'all', delta: -1, reason: 'Negative check' },
    });
    assert.equal(negativeAll.status, 200);
    assert.equal(negativeAll.data.affectedUsers, 2); // owner & alice
    assert.equal(negativeAll.data.skippedUsers, 1); // bob skipped at 0
  } finally {
    await cleanup();
  }
});
