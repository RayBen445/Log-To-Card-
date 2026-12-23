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
    options?: {
      token?: string;
      body?: unknown;
    }
  ) => Promise<{ status: number; data: T }>;
}

async function createTestServer(): Promise<{
  client: TestClient;
  cleanup: () => Promise<void>;
}> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-verified-test-'));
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
    user: { id: string; username: string; isVerified?: boolean; isPro?: boolean };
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

test('admin verification toggle, dual badges, and public visibility', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'owneruser',
      fullName: 'Primary Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    assert.equal(owner.user.isVerified, true);

    const creator = await signupUser(client, {
      username: 'janecreator',
      fullName: 'Jane Creator',
      email: 'jane@example.com',
    });
    assert.equal(creator.user.isVerified, false);

    // Non-admin cannot verify anyone.
    const forbiddenRes = await client.request<{ error: string }>(
      'PATCH',
      `/api/owner/users/${creator.user.id}/verification`,
      { token: creator.token, body: { isVerified: true } }
    );
    assert.equal(forbiddenRes.status, 403);

    // Invalid payload returns 400.
    const badRes = await client.request<{ error: string }>(
      'PATCH',
      `/api/owner/users/${creator.user.id}/verification`,
      { token: owner.token, body: { isVerified: 'yes' } }
    );
    assert.equal(badRes.status, 400);

    // Trigger official changelog account sync and confirm @logtocard is verified + pro.
    await client.request('GET', '/api/explore');
    const officialProfile = await client.request<{
      creator: { username: string; isVerified: boolean; isPro: boolean };
    }>('GET', '/api/creators/logtocard');
    assert.equal(officialProfile.status, 200);
    assert.equal(officialProfile.data.creator.isVerified, true);
    assert.equal(officialProfile.data.creator.isPro, true);

    // Official system account cannot be unverified.
    const officialRes = await client.request<{ error: string }>(
      'PATCH',
      '/api/owner/users/usr_logtocard_official/verification',
      { token: owner.token, body: { isVerified: false } }
    );
    assert.equal(officialRes.status, 400);

    // Create a public card for the creator.
    const createdCardRes = await client.request<{
      card: { id: string };
    }>('POST', '/api/cards', {
      token: creator.token,
      body: {
        quote: 'Shipping dual verified and pro badges.',
        author: '@janecreator',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        visibility: 'public',
      },
    });
    assert.equal(createdCardRes.status, 201);
    const cardId = createdCardRes.data.card.id;

    // Before verification, creator and public card show ownerIsVerified: false.
    const beforeProfile = await client.request<{
      creator: { isVerified: boolean; isPro: boolean };
      cards: Array<{ id: string; ownerIsVerified?: boolean }>;
    }>('GET', '/api/creators/janecreator');
    assert.equal(beforeProfile.status, 200);
    assert.equal(beforeProfile.data.creator.isVerified, false);

    // Admin grants verification.
    const verifyRes = await client.request<{
      user: { id: string; isVerified: boolean };
    }>('PATCH', `/api/owner/users/${creator.user.id}/verification`, {
      token: owner.token,
      body: { isVerified: true },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.user.isVerified, true);

    // Creator profile reflects verified badge.
    const afterProfile = await client.request<{
      creator: { isVerified: boolean; isPro: boolean };
      cards: Array<{ id: string; ownerIsVerified?: boolean }>;
    }>('GET', '/api/creators/janecreator');
    assert.equal(afterProfile.status, 200);
    assert.equal(afterProfile.data.creator.isVerified, true);
    const profileCard = afterProfile.data.cards.find((c) => c.id === cardId);
    assert.equal(profileCard?.ownerIsVerified, true);

    // Explore feed reflects ownerIsVerified: true.
    const exploreRes = await client.request<{
      cards: Array<{ id: string; ownerIsVerified?: boolean }>;
    }>('GET', '/api/explore');
    assert.equal(exploreRes.status, 200);
    const exploreCard = exploreRes.data.cards.find((c) => c.id === cardId);
    assert.equal(exploreCard?.ownerIsVerified, true);

    // Public card endpoint reflects ownerIsVerified: true.
    const publicCardRes = await client.request<{
      card: { id: string; ownerIsVerified?: boolean };
    }>('GET', `/api/public-cards/${cardId}`);
    assert.equal(publicCardRes.status, 200);
    assert.equal(publicCardRes.data.card.ownerIsVerified, true);

    // Admin revokes verification.
    const unverifyRes = await client.request<{
      user: { id: string; isVerified: boolean };
    }>('PATCH', `/api/owner/users/${creator.user.id}/verification`, {
      token: owner.token,
      body: { isVerified: false },
    });
    assert.equal(unverifyRes.status, 200);
    assert.equal(unverifyRes.data.user.isVerified, false);

    // Creator receives notifications for both grant and removal.
    const notifRes = await client.request<{
      notifications: Array<{ title: string }>;
    }>('GET', '/api/notifications', { token: creator.token });
    assert.equal(notifRes.status, 200);
    const titles = notifRes.data.notifications.map((n) => n.title);
    assert.ok(titles.includes('Account verified'));
    assert.ok(titles.includes('Verification badge removed'));

    // Public card endpoint now shows ownerIsVerified: false.
    const finalCardRes = await client.request<{
      card: { id: string; ownerIsVerified?: boolean };
    }>('GET', `/api/public-cards/${cardId}`);
    assert.equal(finalCardRes.status, 200);
    assert.equal(finalCardRes.data.card.ownerIsVerified, false);
  } finally {
    await cleanup();
  }
});
