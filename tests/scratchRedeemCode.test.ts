import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';

interface TestClient {
  close: () => Promise<void>;
  request: <T = Record<string, unknown>>(
    method: string,
    urlPath: string,
    options?: { token?: string; editToken?: string; body?: unknown }
  ) => Promise<{ status: number; data: T }>;
}

async function createTestServer(): Promise<{
  client: TestClient;
  cleanup: () => Promise<void>;
}> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-scratch-redeem-'));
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
      options?: { token?: string; editToken?: string; body?: unknown }
    ) {
      const headers: Record<string, string> = {};
      if (options?.token) headers.Authorization = `Bearer ${options.token}`;
      if (options?.editToken) headers['X-Scratch-Edit-Token'] = options.editToken;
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

test('admin redeem code can be attached to a scratch card, updated, cleared, and redeemed after reveal', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signup(client, {
      username: 'rayben_owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const viewer = await signup(client, {
      username: 'lucky_viewer',
      email: 'viewer@example.com',
    });

    // 1. Admin creates an active redeem code
    const createCodeRes = await client.request<{
      codes: Array<{ id: string; code: string; creditReward: number }>;
      error?: string;
    }>('POST', '/api/owner/redeem-codes', {
      token: owner.token,
      body: {
        code: 'SCRATCH-DROP-25',
        creditReward: 25,
        maxUses: 10,
        maxUsesPerUser: 1,
        isPublic: false,
        note: 'Scratch reveal drop',
      },
    });
    assert.equal(createCodeRes.status, 201, createCodeRes.data.error);
    assert.equal(createCodeRes.data.codes[0].code, 'SCRATCH-DROP-25');

    // 2. Owner creates a scratch card with lowercase/dirty redeemCode input — sanitized on server
    const createScratchRes = await client.request<{
      scratchCard: { id: string; redeemCode?: string; visibility: string };
      error?: string;
    }>('POST', '/api/scratch', {
      token: owner.token,
      body: {
        coverPrompt: 'Scratch to unlock bonus credits',
        headerBadge: 'CREDIT DROP',
        revealMessage: 'Claim +25 credits below!',
        redeemCode: ' scratch-drop-25!! ',
        visibility: 'public',
      },
    });
    assert.equal(createScratchRes.status, 201, createScratchRes.data.error);
    const scratchId = createScratchRes.data.scratchCard.id;
    assert.equal(createScratchRes.data.scratchCard.redeemCode, 'SCRATCH-DROP-25');

    // 3. Public viewer fetches the scratch card and redeems the revealed code
    const getRes = await client.request<{
      scratchCard: { id: string; redeemCode?: string };
    }>('GET', `/api/scratch/${encodeURIComponent(scratchId)}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.scratchCard.redeemCode, 'SCRATCH-DROP-25');

    const redeemRes = await client.request<{
      creditsAwarded: number;
      summary: { balance: number };
      error?: string;
    }>('POST', '/api/credits/redeem', {
      token: viewer.token,
      body: {
        code: getRes.data.scratchCard.redeemCode,
        idempotencyKey: `scratch_${scratchId}_claim`,
      },
    });
    assert.equal(redeemRes.status, 200, redeemRes.data.error);
    assert.equal(redeemRes.data.creditsAwarded, 25);
    assert.ok(redeemRes.data.summary.balance >= 55); // 30 starter + 25 redeemed

    // 4. Updating another field without sending redeemCode preserves it; sending empty clears it
    const preserveRes = await client.request<{
      scratchCard: { redeemCode?: string; coverPrompt: string };
    }>('PUT', `/api/scratch/${encodeURIComponent(scratchId)}`, {
      token: owner.token,
      body: {
        coverPrompt: 'Updated Scratch Header',
        revealMessage: 'Claim +25 credits below!',
      },
    });
    assert.equal(preserveRes.status, 200);
    assert.equal(preserveRes.data.scratchCard.coverPrompt, 'Updated Scratch Header');
    assert.equal(preserveRes.data.scratchCard.redeemCode, 'SCRATCH-DROP-25');

    const clearRes = await client.request<{
      scratchCard: { redeemCode?: string };
    }>('PUT', `/api/scratch/${encodeURIComponent(scratchId)}`, {
      token: owner.token,
      body: {
        revealMessage: 'Claim +25 credits below!',
        redeemCode: '',
      },
    });
    assert.equal(clearRes.status, 200);
    assert.equal(clearRes.data.scratchCard.redeemCode, undefined);

    // 5. Guests and non-admin users are strictly blocked from attaching redeem codes
    const guestAttempt = await client.request<{ error?: string }>('POST', '/api/scratch', {
      body: {
        revealMessage: 'Freebie drop',
        redeemCode: 'SCRATCH-DROP-25',
      },
    });
    assert.equal(guestAttempt.status, 403);

    const nonAdminCreateAttempt = await client.request<{ error?: string }>(
      'POST',
      '/api/scratch',
      {
        token: viewer.token,
        body: {
          revealMessage: 'Trying to inject a code',
          redeemCode: 'SCRATCH-DROP-25',
        },
      }
    );
    assert.equal(nonAdminCreateAttempt.status, 403);

    const viewerPlainCreate = await client.request<{
      scratchCard: { id: string };
    }>('POST', '/api/scratch', {
      token: viewer.token,
      body: {
        revealMessage: 'Regular scratch card without code',
      },
    });
    assert.equal(viewerPlainCreate.status, 201);

    const nonAdminPutAttempt = await client.request<{ error?: string }>(
      'PUT',
      `/api/scratch/${encodeURIComponent(viewerPlainCreate.data.scratchCard.id)}`,
      {
        token: viewer.token,
        body: {
          revealMessage: 'Updated message',
          redeemCode: 'SCRATCH-DROP-25',
        },
      }
    );
    assert.equal(nonAdminPutAttempt.status, 403);
  } finally {
    await cleanup();
  }
});
