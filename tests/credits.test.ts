import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';

interface TestClient {
  baseUrl: string;
  close: () => Promise<void>;
  request: <T = Record<string, unknown>>(
    method: string,
    urlPath: string,
    options?: { token?: string; body?: unknown }
  ) => Promise<{ status: number; data: T }>;
}

async function createTestServer(): Promise<{ client: TestClient; cleanup: () => Promise<void> }> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-credits-test-'));
  const storePath = path.join(tempDir, 'store.json');
  const app = createApiApp({ storePath, disableR2: true });
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind test HTTP server.');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const client: TestClient = {
    baseUrl,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
    async request<T = Record<string, unknown>>(
      method: string,
      urlPath: string,
      options?: { token?: string; body?: unknown }
    ): Promise<{ status: number; data: T }> {
      const headers: Record<string, string> = {};
      if (options?.token) headers.Authorization = `Bearer ${options.token}`;
      if (options?.body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const text = await res.text();
      const data = text ? (JSON.parse(text) as T) : ({} as T);
      return { status: res.status, data };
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

async function signupUser(
  client: TestClient,
  input: { username: string; fullName: string; email: string }
) {
  const res = await client.request<{
    token: string;
    user: { id: string; username: string; creditsBalance: number };
    error?: string;
  }>('POST', '/api/auth/signup', {
    body: {
      username: input.username,
      fullName: input.fullName,
      email: input.email,
      password: 'Password123',
      confirmPassword: 'Password123',
    },
  });
  assert.equal(res.status, 201, `Expected 201 signup, got ${res.status}: ${res.data.error}`);
  return res.data;
}

test('Initial 30 credits granted once, never auto-restored, and card lifecycle billing works', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const alice = await signupUser(client, {
      username: 'alice_creator',
      fullName: 'Alice Creator',
      email: 'alice@example.com',
    });
    assert.equal(alice.user.creditsBalance, 30);

    const summary1 = await client.request<{
      balance: number;
      totalReceived: number;
      totalSpent: number;
      costs: { createCard: number; renewRetention: number; editCard: number; downloadCard: number };
      transactions: Array<{ type: string; amount: number; previousBalance: number; newBalance: number }>;
    }>('GET', '/api/credits/summary', { token: alice.token });

    assert.equal(summary1.status, 200);
    assert.equal(summary1.data.balance, 30);
    assert.equal(summary1.data.totalReceived, 30);
    assert.equal(summary1.data.totalSpent, 0);
    assert.deepEqual(summary1.data.costs, {
      createCard: 2,
      renewRetention: 2,
      editCard: 0,
      downloadCard: 0,
    });
    assert.equal(summary1.data.transactions.length, 1);
    assert.equal(summary1.data.transactions[0].type, 'initial_grant');

    // Create card with idempotency key -> costs 2 credits; retry with same key -> no double charge
    const idemKey = 'card_idem_first_001';
    const created1 = await client.request<{
      card: { id: string };
      creditSummary: { balance: number; totalSpent: number };
      deduplicated: boolean;
    }>('POST', '/api/cards', {
      token: alice.token,
      body: {
        quote: 'First shipped milestone',
        author: '@alice_creator',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        idempotencyKey: idemKey,
      },
    });
    assert.equal(created1.status, 201);
    assert.equal(created1.data.creditSummary.balance, 28);
    assert.equal(created1.data.creditSummary.totalSpent, 2);

    const retried = await client.request<{
      card: { id: string };
      creditSummary: { balance: number };
      deduplicated: boolean;
    }>('POST', '/api/cards', {
      token: alice.token,
      body: {
        quote: 'First shipped milestone',
        author: '@alice_creator',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        idempotencyKey: idemKey,
      },
    });
    assert.equal(retried.status, 200);
    assert.equal(retried.data.deduplicated, true);
    assert.equal(retried.data.card.id, created1.data.card.id);
    assert.equal(retried.data.creditSummary.balance, 28);

    // Editing and downloading (tracking export) existing card are FREE
    const edited = await client.request('PUT', `/api/cards/${created1.data.card.id}`, {
      token: alice.token,
      body: { quote: 'Updated milestone copy' },
    });
    assert.equal(edited.status, 200);

    const trackedExport = await client.request('POST', `/api/cards/${created1.data.card.id}/track`, {
      token: alice.token,
      body: { type: 'export' },
    });
    assert.equal(trackedExport.status, 200);

    // Duplicate costs 2 credits (28 -> 26)
    const dupRes = await client.request<{ creditSummary: { balance: number } }>(
      'POST',
      `/api/cards/${created1.data.card.id}/duplicate`,
      { token: alice.token, body: { idempotencyKey: 'dup_001' } }
    );
    assert.equal(dupRes.status, 201);
    assert.equal(dupRes.data.creditSummary.balance, 26);

    // Create 13 more cards to exhaust remaining 26 credits (15 total cards = 30 credits)
    for (let i = 0; i < 13; i += 1) {
      const c = await client.request('POST', '/api/cards', {
        token: alice.token,
        body: { quote: `Milestone #${i + 3}`, author: '@alice_creator' },
      });
      assert.equal(c.status, 201);
    }

    // Balance should now be 0; 16th card fails with 402; signing in again must NOT restore credits
    const exhaustedSummary = await client.request<{ balance: number }>(
      'GET',
      '/api/credits/summary',
      { token: alice.token }
    );
    assert.equal(exhaustedSummary.data.balance, 0);

    const failed16th = await client.request<{ error: string }>('POST', '/api/cards', {
      token: alice.token,
      body: { quote: 'Should fail at 0 credits' },
    });
    assert.equal(failed16th.status, 402);

    const signInAgain = await client.request<{ user: { creditsBalance: number } }>(
      'POST',
      '/api/auth/signin',
      {
        body: { mode: 'username', identifier: 'alice_creator', password: 'Password123' },
      }
    );
    assert.equal(signInAgain.status, 200);
    assert.equal(signInAgain.data.user.creditsBalance, 0);
  } finally {
    await cleanup();
  }
});

test('Atomic concurrency, recipient lookup privacy, irreversible transfers, notifications, and voluntary credit removal', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const sender = await signupUser(client, {
      username: 'sender_dev',
      fullName: 'Sender Dev',
      email: 'sender@example.com',
    });
    const recipient = await signupUser(client, {
      username: 'receiver_dev',
      fullName: 'Receiver Dev',
      email: 'secret-recipient@example.com',
    });

    // Recipient lookup verifies username & fullName without leaking email
    const lookup = await client.request<{
      recipient: { username: string; fullName: string; email?: string };
    }>('GET', '/api/credits/recipient-lookup?username=@receiver_dev', {
      token: sender.token,
    });
    assert.equal(lookup.status, 200);
    assert.equal(lookup.data.recipient.username, 'receiver_dev');
    assert.equal(lookup.data.recipient.fullName, 'Receiver Dev');
    assert.equal(lookup.data.recipient.email, undefined);

    // Unconfirmed transfer must be rejected
    const unconfirmed = await client.request('POST', '/api/credits/transfer', {
      token: sender.token,
      body: {
        recipientUsername: 'receiver_dev',
        amount: 5,
        confirmed: false,
      },
    });
    assert.equal(unconfirmed.status, 400);

    // Self-transfer must be rejected
    const selfTx = await client.request('POST', '/api/credits/transfer', {
      token: sender.token,
      body: {
        recipientUsername: 'sender_dev',
        amount: 5,
        confirmed: true,
      },
    });
    assert.equal(selfTx.status, 400);

    // Confirmed transfer sends credits atomically, pairs referenceId, and notifies both accounts
    const txRes = await client.request<{
      transferId: string;
      summary: { balance: number; totalSpent: number };
    }>('POST', '/api/credits/transfer', {
      token: sender.token,
      body: {
        recipientUsername: 'receiver_dev',
        amount: 10,
        note: 'Enjoy!',
        confirmed: true,
        idempotencyKey: 'trf_001',
      },
    });
    assert.equal(txRes.status, 201);
    assert.equal(txRes.data.summary.balance, 20);
    assert.equal(txRes.data.summary.totalSpent, 10);

    const recSummary = await client.request<{
      balance: number;
      totalReceived: number;
      transactions: Array<{ type: string; referenceId: string; amount: number }>;
      notifications: Array<{ id: string; type: string; read: boolean }>;
      unreadNotificationCount: number;
    }>('GET', '/api/credits/summary', { token: recipient.token });
    assert.equal(recSummary.data.balance, 40);
    assert.equal(recSummary.data.totalReceived, 40);
    assert.equal(recSummary.data.transactions[0].type, 'transfer_in');
    assert.equal(recSummary.data.transactions[0].referenceId, txRes.data.transferId);
    assert.equal(recSummary.data.unreadNotificationCount, 1);

    // Mark notification read
    const markRes = await client.request<{ unreadCount: number }>(
      'POST',
      '/api/notifications/mark-read',
      { token: recipient.token, body: { notificationId: recSummary.data.notifications[0].id } }
    );
    assert.equal(markRes.status, 200);
    assert.equal(markRes.data.unreadCount, 0);

    // Concurrent transfers beyond remaining 20 credits must never allow negative balance
    const concurrentResults = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        client.request('POST', '/api/credits/transfer', {
          token: sender.token,
          body: {
            recipientUsername: 'receiver_dev',
            amount: 8,
            confirmed: true,
            idempotencyKey: `trf_race_${idx}`,
          },
        })
      )
    );
    const successes = concurrentResults.filter((r) => r.status === 201).length;
    assert.equal(successes, 2); // 20 >= 8*2, remaining 4 < 8

    const senderAfterRace = await client.request<{ balance: number }>(
      'GET',
      '/api/credits/summary',
      { token: sender.token }
    );
    assert.equal(senderAfterRace.data.balance, 4);

    // Voluntary removal beyond balance fails; removing 4 succeeds cleanly and credits nobody else
    const overRemove = await client.request('POST', '/api/credits/remove', {
      token: sender.token,
      body: { amount: 5, confirmed: true },
    });
    assert.equal(overRemove.status, 400);

    const burnRes = await client.request<{ summary: { balance: number } }>(
      'POST',
      '/api/credits/remove',
      {
        token: sender.token,
        body: { amount: 4, reason: 'Cleanup', confirmed: true, idempotencyKey: 'rmv_1' },
      }
    );
    assert.equal(burnRes.status, 200);
    assert.equal(burnRes.data.summary.balance, 0);
  } finally {
    await cleanup();
  }
});

test('Redeem code limits, batch creation, attempt history, brute-force limiter, and owner adjustments/config', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'heritage_owner',
      fullName: 'Heritage Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const member = await signupUser(client, {
      username: 'regular_user',
      fullName: 'Regular User',
      email: 'regular@example.com',
    });

    // Non-owner must be forbidden from admin routes
    const forbidden = await client.request('GET', '/api/owner/redeem-codes', {
      token: member.token,
    });
    assert.equal(forbidden.status, 403);

    // Owner creates single code + batch of 3 codes + expired/inactive codes
    const singleCreate = await client.request<{ codes: Array<{ id: string; code: string }> }>(
      'POST',
      '/api/owner/redeem-codes',
      {
        token: owner.token,
        body: {
          code: 'SHIP-25',
          creditReward: 25,
          maxUses: 5,
          maxUsesPerUser: 1,
          note: 'Launch promo',
        },
      }
    );
    assert.equal(singleCreate.status, 201);
    assert.equal(singleCreate.data.codes[0].code, 'SHIP-25');

    const batchCreate = await client.request<{ codes: Array<{ id: string; code: string }> }>(
      'POST',
      '/api/owner/redeem-codes',
      {
        token: owner.token,
        body: {
          count: 3,
          prefix: 'BATCH',
          creditReward: 10,
          maxUses: 1,
          maxUsesPerUser: 1,
        },
      }
    );
    assert.equal(batchCreate.status, 201);
    assert.equal(batchCreate.data.codes.length, 3);

    // Deactivate first batch code and verify inactive code fails
    const deactivated = await client.request<{ code: { active: boolean } }>(
      'PATCH',
      `/api/owner/redeem-codes/${batchCreate.data.codes[0].id}`,
      { token: owner.token, body: { active: false } }
    );
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.data.code.active, false);

    const redeemInactive = await client.request('POST', '/api/credits/redeem', {
      token: member.token,
      body: { code: batchCreate.data.codes[0].code },
    });
    assert.equal(redeemInactive.status, 400);

    // Past expiration rejected at creation; short-lived code expires before redemption
    const pastCreate = await client.request('POST', '/api/owner/redeem-codes', {
      token: owner.token,
      body: {
        code: 'PAST-CODE',
        creditReward: 15,
        maxUses: 10,
        maxUsesPerUser: 1,
        expiresAtMs: Date.now() - 60_000,
      },
    });
    assert.equal(pastCreate.status, 400);

    const expiredCreate = await client.request<{ codes: Array<{ code: string }> }>(
      'POST',
      '/api/owner/redeem-codes',
      {
        token: owner.token,
        body: {
          code: 'OLD-CODE',
          creditReward: 15,
          maxUses: 10,
          maxUsesPerUser: 1,
          expiresAtMs: Date.now() + 80,
        },
      }
    );
    assert.equal(expiredCreate.status, 201);
    await new Promise((r) => setTimeout(r, 110));
    const redeemExpired = await client.request('POST', '/api/credits/redeem', {
      token: member.token,
      body: { code: 'OLD-CODE' },
    });
    assert.equal(redeemExpired.status, 400);

    // Valid redemption + duplicate idempotency retry + per-user limit rejection
    const okRedeem = await client.request<{
      creditsAwarded: number;
      summary: { balance: number };
    }>('POST', '/api/credits/redeem', {
      token: member.token,
      body: { code: 'ship-25', idempotencyKey: 'rdm_same' },
    });
    assert.equal(okRedeem.status, 200);
    assert.equal(okRedeem.data.creditsAwarded, 25);
    assert.equal(okRedeem.data.summary.balance, 55);

    const idempotentRedeem = await client.request<{
      deduplicated: boolean;
      summary: { balance: number };
    }>('POST', '/api/credits/redeem', {
      token: member.token,
      body: { code: 'SHIP-25', idempotencyKey: 'rdm_same' },
    });
    assert.equal(idempotentRedeem.status, 200);
    assert.equal(idempotentRedeem.data.deduplicated, true);
    assert.equal(idempotentRedeem.data.summary.balance, 55);

    const secondPerUser = await client.request('POST', '/api/credits/redeem', {
      token: member.token,
      body: { code: 'SHIP-25', idempotencyKey: 'rdm_second' },
    });
    assert.equal(secondPerUser.status, 409);

    // Member should see BOTH successful and failed attempts in redemptionAttempts
    const memberSummary = await client.request<{
      redemptionAttempts: Array<{ codeEntered: string; success: boolean }>;
    }>('GET', '/api/credits/summary', { token: member.token });
    assert.ok(memberSummary.data.redemptionAttempts.some((a) => a.success));
    assert.ok(memberSummary.data.redemptionAttempts.some((a) => !a.success));

    // Owner credit adjustment & platform config update
    const adj = await client.request<{ balance: number }>('POST', '/api/owner/credits/adjust', {
      token: owner.token,
      body: { username: 'regular_user', delta: -5, reason: 'Correction test' },
    });
    assert.equal(adj.status, 200);
    assert.equal(adj.data.balance, 50);

    const cfgPatch = await client.request<{
      config: { proRetentionDays: number | null; proStorageLimit: number; creditPurchasesEnabled: boolean };
    }>('PATCH', '/api/owner/platform-config', {
      token: owner.token,
      body: { proRetentionDays: 365, proStorageLimit: 750, creditPurchasesEnabled: false },
    });
    assert.equal(cfgPatch.status, 200);
    assert.equal(cfgPatch.data.config.proRetentionDays, 365);
    assert.equal(cfgPatch.data.config.proStorageLimit, 750);

    // Brute-force limiter triggers 429 after 8 rapid failures
    for (let i = 0; i < 8; i += 1) {
      await client.request('POST', '/api/credits/redeem', {
        token: member.token,
        body: { code: `INVALID-${i}` },
      });
    }
    const rateLimited = await client.request('POST', '/api/credits/redeem', {
      token: member.token,
      body: { code: 'INVALID-99' },
    });
    assert.equal(rateLimited.status, 429);
  } finally {
    await cleanup();
  }
});
