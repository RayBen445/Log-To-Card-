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

async function signup(client: TestClient, username: string) {
  const response = await client.request<{
    token: string;
    user: { id: string };
    error?: string;
  }>('POST', '/api/auth/signup', {
    body: {
      username,
      fullName: username,
      email: `${username}@example.com`,
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptedLegalDocuments: true,
    },
  });
  assert.equal(response.status, 201, response.data.error);
  return response.data;
}

test('Close Friends scratch cards are private at every link and feed entry point and access revokes on removal', async () => {
  const { client, cleanup } = await createTestClient();
  try {
    const creator = await signup(client, 'scratch_creator');
    const friend = await signup(client, 'scratch_friend');
    const closeCard = await client.request<{
      scratchCard: { id: string; visibility: string };
      error?: string;
    }>('POST', '/api/scratch', {
      token: creator.token,
      body: { revealMessage: 'Only approved friends can read this', visibility: 'close_friends' },
    });
    assert.equal(closeCard.status, 201, closeCard.data.error);
    assert.equal(closeCard.data.scratchCard.visibility, 'close_friends');

    const guestPrivateCreate = await client.request('POST', '/api/scratch', {
      body: { revealMessage: 'Cannot create a restricted guest card', visibility: 'close_friends' },
    });
    assert.equal(guestPrivateCreate.status, 401);

    const ownerHistory = await client.request<{ scratchCards: Array<{ id: string }> }>(
      'GET',
      '/api/scratch',
      { token: creator.token }
    );
    assert.ok(ownerHistory.data.scratchCards.some((card) => card.id === closeCard.data.scratchCard.id));
    assert.equal(
      (await client.request('GET', `/api/scratch/${closeCard.data.scratchCard.id}`)).status,
      404
    );
    assert.equal(
      (
        await client.request('GET', `/api/scratch/${closeCard.data.scratchCard.id}`, {
          token: friend.token,
        })
      ).status,
      404
    );
    assert.equal(
      (
        await client.request('POST', `/api/scratch/${closeCard.data.scratchCard.id}/reveal`)
      ).status,
      404
    );

    const rawStore = JSON.parse(await fs.readFile(client.storePath, 'utf8')) as {
      closeFriendRequests: Array<{
        id: string;
        requesterId: string;
        recipientId: string;
        status: string;
        createdAtMs: number;
      }>;
    };
    rawStore.closeFriendRequests.push({
      id: 'test_accepted_relationship',
      requesterId: creator.user.id,
      recipientId: friend.user.id,
      status: 'accepted',
      createdAtMs: Date.now(),
    });
    await fs.writeFile(client.storePath, JSON.stringify(rawStore, null, 2), 'utf8');

    const friendView = await client.request<{
      scratchCard: { id: string; revealMessage: string };
    }>('GET', `/api/scratch/${closeCard.data.scratchCard.id}`, { token: friend.token });
    assert.equal(friendView.status, 200);
    assert.equal(friendView.data.scratchCard.revealMessage, 'Only approved friends can read this');

    const privateCard = await client.request<{ scratchCard: { id: string } }>(
      'POST',
      '/api/scratch',
      { token: creator.token, body: { revealMessage: 'Private remains owner only', visibility: 'private' } }
    );
    assert.equal(privateCard.status, 201);
    assert.equal(
      (
        await client.request('GET', `/api/scratch/${privateCard.data.scratchCard.id}`, {
          token: friend.token,
        })
      ).status,
      404
    );

    const feed = await client.request<{
      cards: unknown[];
      scratchCards: Array<{ id: string; coverPrompt: string; revealMessage?: string }>;
    }>('GET', '/api/close-friends/feed', { token: friend.token });
    assert.equal(feed.status, 200);
    assert.ok(feed.data.scratchCards.some((card) => card.id === closeCard.data.scratchCard.id));
    assert.equal(feed.data.scratchCards.some((card) => card.id === privateCard.data.scratchCard.id), false);
    assert.equal('revealMessage' in feed.data.scratchCards[0], false);

    const nonOwnerVisibility = await client.request(
      'PATCH',
      `/api/scratch/${closeCard.data.scratchCard.id}/visibility`,
      { token: friend.token, body: { visibility: 'public' } }
    );
    assert.equal(nonOwnerVisibility.status, 404);

    const removed = await client.request('DELETE', '/api/close-friends/scratch_creator', {
      token: friend.token,
    });
    assert.equal(removed.status, 200);
    assert.equal(
      (
        await client.request('GET', `/api/scratch/${closeCard.data.scratchCard.id}`, {
          token: friend.token,
        })
      ).status,
      404
    );
    const emptyFriendFeed = await client.request<{ scratchCards: unknown[] }>(
      'GET',
      '/api/close-friends/feed',
      { token: friend.token }
    );
    assert.deepEqual(emptyFriendFeed.data.scratchCards, []);

    const visibilityChanged = await client.request<{ scratchCard: { visibility: string } }>(
      'PATCH',
      `/api/scratch/${closeCard.data.scratchCard.id}/visibility`,
      { token: creator.token, body: { visibility: 'public' } }
    );
    assert.equal(visibilityChanged.status, 200);
    assert.equal(visibilityChanged.data.scratchCard.visibility, 'public');
    assert.equal(
      (await client.request('GET', `/api/scratch/${closeCard.data.scratchCard.id}`)).status,
      200
    );
  } finally {
    await cleanup();
  }
});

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

    const guestCannotChangeVisibility = await client.request(
      'PUT',
      `/api/scratch/${encodeURIComponent(cardId)}`,
      {
        editToken,
        body: {
          coverPrompt: 'Guest cannot change access',
          revealMessage: 'Still public only',
          foilStyle: 'emerald',
          logoVariant: 'fan',
          theme: 'midnight-dark',
          font: 'sans',
          aspectRatio: '1:1',
          visibility: 'private',
        },
      }
    );
    assert.equal(guestCannotChangeVisibility.status, 403);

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
