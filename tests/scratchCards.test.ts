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
    options?: { token?: string; editToken?: string; body?: unknown }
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

test('scratch card history, authorized guest edit preserving ID, unauthorized guard, and delete work end to end', async () => {
  const { client, cleanup } = await createTestClient();
  try {
    // 1. Create a premium rose-gold card with headerBadge and layout
    const createRes = await client.request<{
      scratchCard: {
        id: string;
        foilStyle: string;
        headerBadge?: string;
        layout?: { textAlign?: string; patternOverlay?: string; accentStyle?: string };
        editKey?: string;
      };
      editToken?: string;
    }>('POST', '/api/scratch', {
      body: {
        coverPrompt: 'VIP Foil Invitation',
        headerBadge: 'PRIVATE EDITION',
        revealMessage: 'Meet us at 8pm',
        attribution: '@host',
        foilStyle: 'rose-gold',
        logoVariant: 'seal',
        theme: 'pro-obsidian-brass',
        font: 'fraunces',
        aspectRatio: '1:1',
        layout: {
          patternOverlay: 'sparkles',
          accentStyle: 'frame',
          textAlign: 'center',
          verticalAlign: 'center',
          paddingScale: 'balanced',
          fontScale: 1,
          backdropStrength: 80,
        },
      },
    });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.scratchCard.foilStyle, 'rose-gold');
    assert.equal(createRes.data.scratchCard.headerBadge, 'PRIVATE EDITION');
    assert.equal(createRes.data.scratchCard.layout?.textAlign, 'center');
    assert.equal(createRes.data.scratchCard.editKey, undefined);
    assert.ok(createRes.data.editToken && createRes.data.editToken.length >= 16);

    const cardId = createRes.data.scratchCard.id;
    const editToken = createRes.data.editToken!;

    // 2. GET /api/scratch/:id must never leak editKey
    const getRes = await client.request<{
      scratchCard: { id: string; editKey?: string };
    }>('GET', `/api/scratch/${encodeURIComponent(cardId)}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.scratchCard.editKey, undefined);

    // 3. History lookup returns only authorized guest tokens
    const historyRes = await client.request<{
      entries: Array<{
        scratchCard: { id: string; coverPrompt: string };
        canEdit: boolean;
        isExpired: boolean;
      }>;
    }>('POST', '/api/scratch/history', {
      body: {
        items: [
          { id: cardId, editToken },
          { id: cardId, editToken: 'wrong-token' },
        ],
      },
    });
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.data.entries.length, 1);
    assert.equal(historyRes.data.entries[0].scratchCard.id, cardId);
    assert.equal(historyRes.data.entries[0].canEdit, true);

    // 4. Unauthorized PUT fails with 403
    const badUpdateRes = await client.request('PUT', `/api/scratch/${encodeURIComponent(cardId)}`, {
      editToken: 'invalid-token',
      body: {
        coverPrompt: 'Tampered',
        revealMessage: 'Tampered',
        foilStyle: 'emerald',
        logoVariant: 'fan',
        theme: 'pro-emerald-atelier',
        font: 'cormorant',
        aspectRatio: '1:1',
      },
    });
    assert.equal(badUpdateRes.status, 403);

    // 5. Authorized PUT updates content & foil while preserving exact card ID
    const updateRes = await client.request<{
      scratchCard: {
        id: string;
        coverPrompt: string;
        revealMessage: string;
        foilStyle: string;
        updatedAtMs?: number;
      };
    }>('PUT', `/api/scratch/${encodeURIComponent(cardId)}`, {
      editToken,
      body: {
        coverPrompt: 'Updated Emerald Pass',
        headerBadge: 'UPDATED VIP',
        revealMessage: 'Doors open at 9pm',
        attribution: '@host',
        foilStyle: 'emerald',
        logoVariant: 'fan',
        theme: 'pro-emerald-atelier',
        font: 'cormorant',
        aspectRatio: '4:5',
      },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.scratchCard.id, cardId);
    assert.equal(updateRes.data.scratchCard.coverPrompt, 'Updated Emerald Pass');
    assert.equal(updateRes.data.scratchCard.revealMessage, 'Doors open at 9pm');
    assert.equal(updateRes.data.scratchCard.foilStyle, 'emerald');
    assert.ok(typeof updateRes.data.scratchCard.updatedAtMs === 'number');

    // 6. Unauthorized DELETE fails with 403, authorized DELETE removes card
    const badDeleteRes = await client.request(
      'DELETE',
      `/api/scratch/${encodeURIComponent(cardId)}`,
      { editToken: 'invalid' }
    );
    assert.equal(badDeleteRes.status, 403);

    const deleteRes = await client.request<{ deleted: boolean }>(
      'DELETE',
      `/api/scratch/${encodeURIComponent(cardId)}`,
      { editToken }
    );
    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.data.deleted, true);

    const afterDeleteGet = await client.request('GET', `/api/scratch/${encodeURIComponent(cardId)}`);
    assert.equal(afterDeleteGet.status, 404);
  } finally {
    await cleanup();
  }
});
