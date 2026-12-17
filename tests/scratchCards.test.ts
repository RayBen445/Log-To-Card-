import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';

interface TestClient {
  storePath: string;
  close: () => Promise<void>;
  request: <T = Record<string, unknown>>(
    method: string,
    urlPath: string,
    options?: { token?: string; body?: unknown }
  ) => Promise<{ status: number; data: T }>;
}

async function createTestClient(): Promise<{
  client: TestClient;
  cleanup: () => Promise<void>;
}> {
  const testDir = await fs.mkdtemp(path.join(process.cwd(), '.test-scratch-cards-'));
  const storePath = path.join(testDir, 'store.json');
  const server = http.createServer(createApiApp({ storePath, disableR2: true }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not start.');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const client: TestClient = {
    storePath,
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
      return {
        status: response.status,
        data: (await response.json()) as T,
      };
    },
  };

  return {
    client,
    async cleanup() {
      await client.close();
      await fs.rm(testDir, { recursive: true, force: true });
    },
  };
}

test('signed-out guests can create, view, and reveal scratch cards using any of the 4 logo variants, and expire after guest window', async () => {
  const { client, cleanup } = await createTestClient();
  try {
    const logoVariants = ['fan', 'stack', 'fold', 'seal'] as const;
    for (const logoVariant of logoVariants) {
      const createRes = await client.request<{
        scratchCard: {
          id: string;
          isGuest: boolean;
          logoVariant: string;
          expiresAtMs: number | null;
          scratchedCount: number;
        };
      }>('POST', '/api/scratch', {
        body: {
          coverPrompt: `Reveal ${logoVariant}`,
          revealMessage: 'Hello without signing in',
          foilStyle: 'brass',
          logoVariant,
          theme: 'midnight-dark',
          font: 'sans',
          aspectRatio: '1:1',
        },
      });

      assert.equal(createRes.status, 201);
      assert.equal(createRes.data.scratchCard.isGuest, true);
      assert.equal(createRes.data.scratchCard.logoVariant, logoVariant);
      assert.ok(
        typeof createRes.data.scratchCard.expiresAtMs === 'number' &&
          createRes.data.scratchCard.expiresAtMs > Date.now()
      );

      const getRes = await client.request<{ scratchCard: { id: string } }>(
        'GET',
        `/api/scratch/${encodeURIComponent(createRes.data.scratchCard.id)}`
      );
      assert.equal(getRes.status, 200);
      assert.equal(getRes.data.scratchCard.id, createRes.data.scratchCard.id);

      const revealRes = await client.request<{ scratchedCount: number }>(
        'POST',
        `/api/scratch/${encodeURIComponent(createRes.data.scratchCard.id)}/reveal`
      );
      assert.equal(revealRes.status, 200);
      assert.equal(revealRes.data.scratchedCount, 1);
    }

    // Expire the first scratch card directly in store to verify 410 expiration handling
    const rawStore = JSON.parse(await fs.readFile(client.storePath, 'utf8')) as {
      scratchCards: { id: string; expiresAtMs: number | null }[];
    };
    const expiredTargetId = rawStore.scratchCards[0].id;
    rawStore.scratchCards[0].expiresAtMs = Date.now() - 5_000;
    await fs.writeFile(client.storePath, JSON.stringify(rawStore, null, 2), 'utf8');

    const expiredGet = await client.request<{ expired?: boolean; error?: string }>(
      'GET',
      `/api/scratch/${encodeURIComponent(expiredTargetId)}`
    );
    assert.equal(expiredGet.status, 410);
    assert.equal(expiredGet.data.expired, true);

    const expiredReveal = await client.request<{ expired?: boolean }>(
      'POST',
      `/api/scratch/${encodeURIComponent(expiredTargetId)}/reveal`
    );
    assert.equal(expiredReveal.status, 410);
  } finally {
    await cleanup();
  }
});

test('cold-start public-cards lookup automatically syncs changelog announcement cards', async () => {
  const { client, cleanup } = await createTestClient();
  try {
    const res = await client.request<{
      card: { id: string; ownerUsername: string; visibility: string };
    }>('GET', '/api/public-cards/card_changelog_v2_11');
    assert.equal(res.status, 200);
    assert.equal(res.data.card.id, 'card_changelog_v2_11');
    assert.equal(res.data.card.ownerUsername, 'logtocard');
    assert.equal(res.data.card.visibility, 'public');
  } finally {
    await cleanup();
  }
});
