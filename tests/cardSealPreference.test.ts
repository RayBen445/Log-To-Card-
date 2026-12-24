import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import { resolveCardOwnerSeal } from '../src/utils/cardOwnerSeal.ts';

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
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-seal-pref-test-'));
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
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
    async request<T = Record<string, unknown>>(
      method: string,
      urlPath: string,
      options?: { token?: string; body?: unknown }
    ) {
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
    user: { id: string; username: string; preferredCardBadge?: string | null };
  }>('POST', '/api/auth/signup', {
    body: {
      username: input.username,
      fullName: input.fullName,
      email: input.email,
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptedLegalDocuments: true,
    },
  });
  assert.equal(res.status, 201);
  return res.data;
}

test('owner seal resolver picks one seal and honours hidden preference', () => {
  assert.equal(
    resolveCardOwnerSeal({ username: 'logtocard', isVerified: true, isPro: true }),
    'official'
  );
  assert.equal(resolveCardOwnerSeal({ username: 'jane', isVerified: true, isPro: true }), 'verified');
  assert.equal(resolveCardOwnerSeal({ username: 'jane', isPro: true }), 'pro');
  assert.equal(resolveCardOwnerSeal({ username: 'jane' }), null);

  // Explicit choice wins over priority order while the badge is still held.
  assert.equal(
    resolveCardOwnerSeal({
      username: 'logtocard',
      isVerified: true,
      isPro: true,
      preferredBadge: 'verified',
    }),
    'verified'
  );
  assert.equal(
    resolveCardOwnerSeal({
      username: 'jane',
      isVerified: true,
      isPro: true,
      preferredBadge: 'pro',
    }),
    'pro'
  );
  assert.equal(
    resolveCardOwnerSeal({ isOfficial: true, officialBadge: 'silver', preferredBadge: 'official' }),
    'officialSilver'
  );

  // Losing the chosen badge falls back to the next one held.
  assert.equal(
    resolveCardOwnerSeal({ username: 'jane', isVerified: true, preferredBadge: 'pro' }),
    'verified'
  );

  // Hidden preference removes the seal regardless of status.
  assert.equal(
    resolveCardOwnerSeal({
      username: 'logtocard',
      isVerified: true,
      isPro: true,
      preferredBadge: 'none',
    }),
    null
  );
});

test('account badge preference persists and is exposed on public cards', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'owneruser',
      fullName: 'Primary Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const creator = await signupUser(client, {
      username: 'janecreator',
      fullName: 'Jane Creator',
      email: 'jane@example.com',
    });
    assert.equal(creator.user.preferredCardBadge ?? null, null);

    // Owner grants the verified tick so the creator has a seal to control.
    const verifyRes = await client.request('PATCH', `/api/owner/users/${creator.user.id}/verification`, {
      token: owner.token,
      body: { isVerified: true },
    });
    assert.equal(verifyRes.status, 200);

    const createdCardRes = await client.request<{ card: { id: string } }>('POST', '/api/cards', {
      token: creator.token,
      body: {
        quote: 'Choose the seal that shows on my cards.',
        author: '@janecreator',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        visibility: 'public',
      },
    });
    assert.equal(createdCardRes.status, 201);
    const cardId = createdCardRes.data.card.id;

    const invalidRes = await client.request<{ error: string }>('PATCH', '/api/account', {
      token: creator.token,
      body: { preferredCardBadge: 'gold' },
    });
    assert.equal(invalidRes.status, 400);

    const hiddenRes = await client.request<{ user: { preferredCardBadge?: string | null } }>(
      'PATCH',
      '/api/account',
      { token: creator.token, body: { preferredCardBadge: 'none' } }
    );
    assert.equal(hiddenRes.status, 200);
    assert.equal(hiddenRes.data.user.preferredCardBadge, 'none');

    const publicCardRes = await client.request<{
      card: { ownerPreferredBadge?: string | null; ownerIsVerified?: boolean };
    }>('GET', `/api/public-cards/${cardId}`);
    assert.equal(publicCardRes.status, 200);
    assert.equal(publicCardRes.data.card.ownerPreferredBadge, 'none');
    assert.equal(publicCardRes.data.card.ownerIsVerified, true);

    const exploreRes = await client.request<{
      cards: Array<{ id: string; ownerPreferredBadge?: string | null }>;
    }>('GET', '/api/explore');
    assert.equal(exploreRes.status, 200);
    assert.equal(
      exploreRes.data.cards.find((card) => card.id === cardId)?.ownerPreferredBadge,
      'none'
    );

    const creatorRes = await client.request<{
      cards: Array<{ id: string; ownerPreferredBadge?: string | null }>;
    }>('GET', '/api/creators/janecreator');
    assert.equal(creatorRes.status, 200);
    assert.equal(
      creatorRes.data.cards.find((card) => card.id === cardId)?.ownerPreferredBadge,
      'none'
    );

    // Resetting returns the account to automatic seal selection.
    const resetRes = await client.request<{ user: { preferredCardBadge?: string | null } }>(
      'PATCH',
      '/api/account',
      { token: creator.token, body: { preferredCardBadge: null } }
    );
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.data.user.preferredCardBadge, null);
  } finally {
    await cleanup();
  }
});
