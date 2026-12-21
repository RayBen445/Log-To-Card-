import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import {
  applyCardTextRangeStyle,
  getCardTextRuns,
  normalizeCardTextLayers,
  remapCardTextRangeStyles,
} from '../src/types/card.ts';

interface TestClient {
  baseUrl: string;
  close: () => Promise<void>;
  request: <T = Record<string, unknown>>(
    method: string,
    urlPath: string,
    options?: { token?: string; body?: unknown }
  ) => Promise<{ status: number; data: T }>;
}

async function createTestServer(): Promise<{
  client: TestClient;
  storePath: string;
  cleanup: () => Promise<void>;
}> {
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
    storePath,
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
    user: { id: string; username: string; creditsBalance: number; plan: string; proTrialExpiresAtMs?: number };
    error?: string;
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
  assert.equal(res.status, 201, `Expected 201 signup, got ${res.status}: ${res.data.error}`);
  return res.data;
}

test('signup requires legal acceptance and account theme preferences persist across sessions', async () => {
  const { client, storePath, cleanup } = await createTestServer();
  try {
    const missingConsent = await client.request<{ error?: string }>(
      'POST',
      '/api/auth/signup',
      {
        body: {
          username: 'consent_creator',
          fullName: 'Consent Creator',
          email: 'consent@example.com',
          password: 'Password123',
          confirmPassword: 'Password123',
        },
      }
    );
    assert.equal(missingConsent.status, 400);
    assert.match(missingConsent.data.error || '', /Terms of Service and Privacy Policy/);

    const account = await signupUser(client, {
      username: 'consent_creator',
      fullName: 'Consent Creator',
      email: 'consent@example.com',
    });
    const savedStore = JSON.parse(await fs.readFile(storePath, 'utf8')) as {
      users: Array<{
        id: string;
        legalDocumentsAcceptedAt?: number;
        legalTermsVersion?: string;
        privacyPolicyVersion?: string;
      }>;
    };
    const savedUser = savedStore.users.find((user) => user.id === account.user.id);
    assert.ok(savedUser?.legalDocumentsAcceptedAt);
    assert.equal(savedUser?.legalTermsVersion, '2026-12-18');
    assert.equal(savedUser?.privacyPolicyVersion, '2026-12-18');

    const invalidTheme = await client.request<{ error?: string }>('PATCH', '/api/account', {
      token: account.token,
      body: { themePreference: 'system' },
    });
    assert.equal(invalidTheme.status, 400);

    const savedTheme = await client.request<{ user: { themePreference?: string } }>(
      'PATCH',
      '/api/account',
      { token: account.token, body: { themePreference: 'light' } }
    );
    assert.equal(savedTheme.status, 200);
    assert.equal(savedTheme.data.user.themePreference, 'light');

    const restoredSession = await client.request<{ user: { themePreference?: string } }>(
      'GET',
      '/api/auth/me',
      { token: account.token }
    );
    assert.equal(restoredSession.status, 200);
    assert.equal(restoredSession.data.user.themePreference, 'light');
  } finally {
    await cleanup();
  }
});

test('regular users cannot activate Pro through account or workspace updates', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const user = await signupUser(client, {
      username: 'starter_creator',
      fullName: 'Starter Creator',
      email: 'starter@example.com',
    });

    const accountUpdate = await client.request<{
      user: { plan: string };
    }>('PATCH', '/api/account', {
      token: user.token,
      body: { plan: 'pro' },
    });
    assert.equal(accountUpdate.status, 200);
    assert.equal(accountUpdate.data.user.plan, 'starter');

    const workspaceUpdate = await client.request<{
      user: { plan: string };
    }>('POST', '/api/workspace', {
      token: user.token,
      body: { plan: 'pro' },
    });
    assert.equal(workspaceUpdate.status, 200);
    assert.equal(workspaceUpdate.data.user.plan, 'starter');
  } finally {
    await cleanup();
  }
});

test('creator profile settings publish safe social links and only owned public featured cards', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const user = await signupUser(client, {
      username: 'profile_creator',
      fullName: 'Profile Creator',
      email: 'profile@example.com',
    });
    const created = await client.request<{ card: { id: string } }>('POST', '/api/cards', {
      token: user.token,
      body: {
        quote: 'A featured public card',
        author: '@profile_creator',
        visibility: 'public',
      },
    });
    assert.equal(created.status, 201);

    const updated = await client.request<{
      user: {
        profilePhotoUrl: string;
        socialLinks: { website: string; x: string; linkedin: string };
        featuredCardIds: string[];
      };
    }>('PATCH', '/api/account', {
      token: user.token,
      body: {
        profilePhotoUrl: 'https://images.example.com/profile.png',
        socialLinks: {
          website: 'https://example.com',
          x: 'https://x.com/profile_creator',
          linkedin: 'https://linkedin.com/in/profile_creator',
        },
        featuredCardIds: [created.data.card.id],
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.user.profilePhotoUrl, 'https://images.example.com/profile.png');
    assert.equal(updated.data.user.socialLinks.website, 'https://example.com/');
    assert.deepEqual(updated.data.user.featuredCardIds, [created.data.card.id]);

    const profile = await client.request<{
      creator: {
        profilePhotoUrl: string;
        socialLinks: { website: string };
        featuredCardIds: string[];
        isPro: boolean;
      };
      cards: Array<{ id: string; ownerIsPro?: boolean }>;
    }>('GET', '/api/creators/profile_creator');
    assert.equal(profile.status, 200);
    assert.equal(profile.data.creator.profilePhotoUrl, 'https://images.example.com/profile.png');
    assert.equal(profile.data.creator.socialLinks.website, 'https://example.com/');
    assert.deepEqual(profile.data.creator.featuredCardIds, [created.data.card.id]);
    assert.equal(profile.data.creator.isPro, false);
    assert.equal(profile.data.cards[0].ownerIsPro, false);

    const explore = await client.request<{
      cards: Array<{ id: string; ownerIsPro?: boolean }>;
    }>('GET', '/api/explore');
    assert.equal(
      explore.data.cards.find((card) => card.id === created.data.card.id)?.ownerIsPro,
      false
    );

    const rejectedLink = await client.request<{ error: string }>('PATCH', '/api/account', {
      token: user.token,
      body: { socialLinks: { website: 'javascript:alert(1)' } },
    });
    assert.equal(rejectedLink.status, 400);
  } finally {
    await cleanup();
  }
});

test('text layers are validated, saved, shared, and included in card version restores', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const user = await signupUser(client, {
      username: 'layer_creator',
      fullName: 'Layer Creator',
      email: 'layer-creator@example.com',
    });
    const proLayerRejected = await client.request<{ error: string }>('POST', '/api/cards', {
      token: user.token,
      body: {
        quote: 'Pro text layer',
        textLayers: [{ id: 'pro-title', text: 'Premium font', font: 'fraunces' }],
      },
    });
    assert.equal(proLayerRejected.status, 403);
    const created = await client.request<{
      card: {
        id: string;
        textLayers: Array<{
          id: string;
          color: string;
          x: number;
          opacity: number;
          textStyles?: Array<{
            start: number;
            end: number;
            color?: string;
            italic?: boolean;
          }>;
        }>;
      };
    }>('POST', '/api/cards', {
      token: user.token,
      body: {
        quote: 'Card with layers',
        visibility: 'public',
        textLayers: [{
          id: 'hero-title',
          name: 'Hero title',
          text: 'Hello layers',
          color: 'javascript:alert(1)',
          x: 140,
          y: 30,
          opacity: 4,
          textStyles: [{ start: 0, end: 5, color: '#12AB34', italic: true }],
        }],
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.card.textLayers.length, 1);
    assert.equal(created.data.card.textLayers[0].color, '#FFFFFF');
    assert.equal(created.data.card.textLayers[0].x, 100);
    assert.equal(created.data.card.textLayers[0].opacity, 1);
    assert.deepEqual(created.data.card.textLayers[0].textStyles, [
      { start: 0, end: 5, color: '#12AB34', italic: true },
    ]);

    const publicCard = await client.request<{
      card: { textLayers: Array<{ text: string }> };
    }>('GET', `/api/public-cards/${created.data.card.id}`);
    assert.equal(publicCard.status, 200);
    assert.equal(publicCard.data.card.textLayers[0].text, 'Hello layers');

    const proEditRejected = await client.request<{ error: string }>(
      'PUT',
      `/api/cards/${created.data.card.id}`,
      {
        token: user.token,
        body: {
          textLayers: [{ id: 'pro-title', text: 'Premium font', font: 'fraunces' }],
        },
      }
    );
    assert.equal(proEditRejected.status, 403);

    const updated = await client.request<{
      card: { versions: Array<{ versionId: string }> };
    }>('PUT', `/api/cards/${created.data.card.id}`, {
      token: user.token,
      body: { quote: 'Edited card', textLayers: [] },
    });
    assert.equal(updated.status, 200);
    const restored = await client.request<{
      card: { quote: string; textLayers: Array<{ text: string }> };
    }>('POST', `/api/cards/${created.data.card.id}/restore-version`, {
      token: user.token,
      body: { versionId: updated.data.card.versions[0].versionId },
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.card.quote, 'Card with layers');
    assert.equal(restored.data.card.textLayers[0].text, 'Hello layers');
  } finally {
    await cleanup();
  }
});

test('selected text formatting composes, survives edits, and is safely normalized', () => {
  const colorAndBold = applyCardTextRangeStyle([], 11, 0, 5, {
    color: '#FF0000',
    bold: true,
  });
  const overlappingItalic = applyCardTextRangeStyle(
    colorAndBold,
    11,
    2,
    4,
    { italic: true }
  );
  assert.deepEqual(overlappingItalic, [
    { start: 0, end: 2, color: '#FF0000', bold: true },
    { start: 2, end: 4, color: '#FF0000', bold: true, italic: true },
    { start: 4, end: 5, color: '#FF0000', bold: true },
  ]);

  const edited = remapCardTextRangeStyles(
    overlappingItalic,
    'hello world',
    'hello! world'
  );
  const runs = getCardTextRuns('hello! world', edited);
  assert.equal(runs.map((run) => run.text).join(''), 'hello! world');
  assert.equal(runs[0].style?.color, '#FF0000');
  const insertedAtStart = remapCardTextRangeStyles(
    [{ start: 0, end: 5, color: '#FF0000' }],
    'hello',
    '!hello'
  );
  assert.equal(getCardTextRuns('!hello', insertedAtStart)[0].style?.color, '#FF0000');
  assert.deepEqual(
    remapCardTextRangeStyles(
      [{ start: 0, end: 5, color: '#FF0000' }],
      'hello',
      'world'
    ),
    []
  );

  const normalized = normalizeCardTextLayers([
    {
      id: 'styled-title',
      text: 'Hello',
      textStyles: [
        { start: -5, end: 2, color: 'javascript:alert(1)', bold: true },
        { start: 1, end: 8, color: '#00FF00', opacity: 5 },
      ],
      gradient: {
        type: 'radial',
        from: '#000000',
        to: '#FFFFFF',
        angle: 90,
        opacity: 4,
        stops: [
          { color: '#FFFFFF', position: 150 },
          { color: '#000000', position: -5 },
        ],
      },
      fontWeight: 1200,
    },
  ]);
  assert.deepEqual(normalized[0].textStyles, [
    { start: 0, end: 1, bold: true },
    { start: 1, end: 2, bold: true, color: '#00FF00', opacity: 1 },
    { start: 2, end: 5, color: '#00FF00', opacity: 1 },
  ]);
  assert.equal(normalized[0].gradient?.type, 'radial');
  assert.equal(normalized[0].gradient?.opacity, 1);
  assert.equal(normalized[0].fontWeight, 900);
  assert.deepEqual(normalized[0].gradient?.stops, [
    { color: '#000000', position: 0 },
    { color: '#FFFFFF', position: 100 },
  ]);
});

test('Starter can use available credits for up to 100 saved cards, then storage is capped', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'owner_account',
      fullName: 'Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const user = await signupUser(client, {
      username: 'storage_creator',
      fullName: 'Storage Creator',
      email: 'storage@example.com',
    });
    const adjustment = await client.request('POST', '/api/owner/credits/adjust', {
      token: owner.token,
      body: {
        username: user.user.username,
        delta: 170,
        reason: 'Provide enough test credits for the Starter card limit',
      },
    });
    assert.equal(adjustment.status, 200);

    for (let index = 0; index < 100; index += 1) {
      const created = await client.request('POST', '/api/cards', {
        token: user.token,
        body: { quote: `Storage card ${index + 1}` },
      });
      assert.equal(created.status, 201, `Card ${index + 1} should fit within Starter storage.`);
    }

    const overLimit = await client.request<{ error: string }>('POST', '/api/cards', {
      token: user.token,
      body: { quote: 'Card beyond Starter storage' },
    });
    assert.equal(overLimit.status, 403);
    assert.match(overLimit.data.error, /up to 100 saved cards/);
  } finally {
    await cleanup();
  }
});

test('Close Friend requests require creator recommendation and real remixes, then gate shared cards', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const creator = await signupUser(client, {
      username: 'close_creator',
      fullName: 'Close Creator',
      email: 'close-creator@example.com',
    });
    const supporter = await signupUser(client, {
      username: 'close_supporter',
      fullName: 'Close Supporter',
      email: 'close-supporter@example.com',
    });
    const publicCard = await client.request<{ card: { id: string } }>('POST', '/api/cards', {
      token: creator.token,
      body: { quote: 'Public creator card', visibility: 'public' },
    });
    assert.equal(publicCard.status, 201);
    const sharedCard = await client.request<{ card: { id: string } }>('POST', '/api/cards', {
      token: creator.token,
      body: {
        quote: 'For Close Friends only',
        visibility: 'close_friends',
        mode: 'greeting',
        modeMeta: { occasion: 'Birthday' },
      },
    });
    assert.equal(sharedCard.status, 201);
    const creatorCards = await client.request<{ cards: Array<{ id: string }> }>(
      'GET',
      '/api/cards',
      { token: creator.token }
    );
    assert.ok(creatorCards.data.cards.some((card) => card.id === sharedCard.data.card.id));
    const publicExplore = await client.request<{ cards: Array<{ id: string }> }>(
      'GET',
      '/api/explore'
    );
    assert.equal(publicExplore.data.cards.some((card) => card.id === sharedCard.data.card.id), false);

    await client.request('PATCH', '/api/close-friends/settings', {
      token: creator.token,
      body: { remixThreshold: 2, requireRecommendation: true },
    });
    const belowThreshold = await client.request<{ error: string }>(
      'POST',
      '/api/creators/close_creator/close-friend-requests',
      { token: supporter.token }
    );
    assert.equal(belowThreshold.status, 403);
    assert.match(belowThreshold.data.error, /Remix at least 2/);

    for (let index = 0; index < 2; index += 1) {
      const remix = await client.request('POST', '/api/cards', {
        token: supporter.token,
        body: {
          quote: `Remix ${index + 1}`,
          remixedFrom: publicCard.data.card.id,
        },
      });
      assert.equal(remix.status, 201);
    }

    const noRecommendation = await client.request<{ error: string }>(
      'POST',
      '/api/creators/close_creator/close-friend-requests',
      { token: supporter.token }
    );
    assert.equal(noRecommendation.status, 403);

    const recommendation = await client.request(
      'POST',
      '/api/creators/close_creator/close-friend-recommendations',
      {
        token: creator.token,
        body: { candidateUsername: 'close_supporter' },
      }
    );
    assert.equal(recommendation.status, 201);

    const request = await client.request<{ request: { id: string } }>(
      'POST',
      '/api/creators/close_creator/close-friend-requests',
      { token: supporter.token }
    );
    assert.equal(request.status, 201);
    const duplicate = await client.request(
      'POST',
      '/api/creators/close_creator/close-friend-requests',
      { token: supporter.token }
    );
    assert.equal(duplicate.status, 409);

    const hiddenPublicCard = await client.request(
      'GET',
      `/api/public-cards/${sharedCard.data.card.id}`
    );
    assert.equal(hiddenPublicCard.status, 404);
    const beforeApproval = await client.request<{ cards: Array<{ id: string }> }>(
      'GET',
      '/api/close-friends/feed',
      { token: supporter.token }
    );
    assert.deepEqual(beforeApproval.data.cards, []);

    const creatorOverview = await client.request<{
      requests: Array<{ id: string; direction: string; status: string }>;
    }>('GET', '/api/close-friends', { token: creator.token });
    assert.ok(
      creatorOverview.data.requests.some(
        (item) =>
          item.id === request.data.request.id &&
          item.direction === 'incoming' &&
          item.status === 'pending'
      )
    );

    const requesterDecision = await client.request(
      'PATCH',
      `/api/close-friend-requests/${request.data.request.id}`,
      { token: supporter.token, body: { decision: 'accept' } }
    );
    assert.equal(requesterDecision.status, 404);
    const approval = await client.request(
      'PATCH',
      `/api/close-friend-requests/${request.data.request.id}`,
      { token: creator.token, body: { decision: 'accept' } }
    );
    assert.equal(approval.status, 200);
    const afterApproval = await client.request<{
      cards: Array<{ id: string; visibility: string; mode?: string; imageMedia?: unknown }>;
    }>('GET', '/api/close-friends/feed', { token: supporter.token });
    assert.equal(afterApproval.data.cards.length, 1);
    assert.equal(afterApproval.data.cards[0].id, sharedCard.data.card.id);
    assert.equal(afterApproval.data.cards[0].visibility, 'close_friends');
    assert.equal(afterApproval.data.cards[0].mode, 'greeting');
    assert.equal(afterApproval.data.cards[0].imageMedia, undefined);

    const thirdCreator = await signupUser(client, {
      username: 'third_creator',
      fullName: 'Third Creator',
      email: 'third-creator@example.com',
    });
    await client.request('PATCH', '/api/close-friends/settings', {
      token: creator.token,
      body: { requestsEnabled: false },
    });
    const disabledRequest = await client.request(
      'POST',
      '/api/creators/close_creator/close-friend-requests',
      { token: thirdCreator.token }
    );
    assert.equal(disabledRequest.status, 403);
    await client.request('PATCH', '/api/close-friends/settings', {
      token: creator.token,
      body: { requestsEnabled: true },
    });
    const unauthorizedRecommendation = await client.request(
      'POST',
      '/api/creators/close_creator/close-friend-recommendations',
      {
        token: thirdCreator.token,
        body: { candidateUsername: 'third_creator' },
      }
    );
    assert.equal(unauthorizedRecommendation.status, 403);
    const friendRecommendation = await client.request(
      'POST',
      '/api/creators/close_creator/close-friend-recommendations',
      {
        token: supporter.token,
        body: { candidateUsername: 'third_creator' },
      }
    );
    assert.equal(friendRecommendation.status, 201);
    for (let index = 0; index < 2; index += 1) {
      const remix = await client.request('POST', '/api/cards', {
        token: thirdCreator.token,
        body: {
          quote: `Third creator remix ${index + 1}`,
          remixedFrom: publicCard.data.card.id,
        },
      });
      assert.equal(remix.status, 201);
    }
    const thirdRequest = await client.request<{ request: { id: string } }>(
      'POST',
      '/api/creators/close_creator/close-friend-requests',
      { token: thirdCreator.token }
    );
    assert.equal(thirdRequest.status, 201);
    const decline = await client.request(
      'PATCH',
      `/api/close-friend-requests/${thirdRequest.data.request.id}`,
      { token: creator.token, body: { decision: 'decline' } }
    );
    assert.equal(decline.status, 200);
    const status = await client.request<{
      canRequest: boolean;
      retryAfterMs: number;
    }>('GET', '/api/close-friends/status/close_creator', {
      token: thirdCreator.token,
    });
    assert.equal(status.data.canRequest, false);
    assert.ok(status.data.retryAfterMs > 0);
    const earlyRetry = await client.request(
      'POST',
      '/api/creators/close_creator/close-friend-requests',
      { token: thirdCreator.token }
    );
    assert.equal(earlyRetry.status, 429);
  } finally {
    await cleanup();
  }
});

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

test('Previously saved uncharged cards reduce a Starter balance once without double-charging paid cards', async () => {
  const { client, storePath, cleanup } = await createTestServer();
  try {
    const alice = await signupUser(client, {
      username: 'legacy_creator',
      fullName: 'Legacy Creator',
      email: 'legacy@example.com',
    });

    const billedCard = await client.request<{ card: { id: string } }>(
      'POST',
      '/api/cards',
      {
        token: alice.token,
        body: { quote: 'Already billed card', author: '@legacy_creator' },
      }
    );
    assert.equal(billedCard.status, 201);

    const store = JSON.parse(await fs.readFile(storePath, 'utf8')) as {
      users: Array<Record<string, unknown>>;
      cards: Array<Record<string, unknown>>;
      creditLedger: Array<Record<string, unknown>>;
    };
    const user = store.users.find((candidate) => candidate.id === alice.user.id);
    assert.ok(user);
    const initializedAt = user.creditsInitializedAt;
    assert.equal(typeof initializedAt, 'number');
    delete user.legacyCardCreditsAdjusted;

    for (const id of ['legacy-card-1', 'legacy-card-2']) {
      store.cards.push({
        id,
        ownerId: alice.user.id,
        quote: 'Saved before the credit allowance',
        author: '@legacy_creator',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        showWatermark: true,
        archived: false,
        visibility: 'private',
        imageKey: '',
        imageUrl: '',
        exportCount: 0,
        viewCount: 0,
        lastExportedAtMs: 0,
        createdAtMs: Number(initializedAt) - 1000,
        updatedAtMs: Number(initializedAt) - 1000,
      });
    }
    await fs.writeFile(storePath, JSON.stringify(store), 'utf8');

    const summary = await client.request<{
      balance: number;
      totalSpent: number;
      transactions: Array<{ type: string; amount: number; referenceId: string }>;
    }>('GET', '/api/credits/summary', { token: alice.token });
    assert.equal(summary.status, 200);
    assert.equal(summary.data.balance, 24);
    assert.equal(summary.data.totalSpent, 6);
    assert.equal(
      summary.data.transactions.filter((transaction) => transaction.type === 'legacy_card_adjustment')
        .length,
      2
    );
    assert.equal(
      summary.data.transactions.some(
        (transaction) => transaction.type === 'legacy_card_adjustment' && transaction.referenceId === billedCard.data.card.id
      ),
      false
    );

    const repeatedSummary = await client.request<{ balance: number; totalSpent: number }>(
      'GET',
      '/api/credits/summary',
      { token: alice.token }
    );
    assert.equal(repeatedSummary.data.balance, 24);
    assert.equal(repeatedSummary.data.totalSpent, 6);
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

test('Owner access toggles, targeted Pro trials, global trials, and announcements are owner-only', async () => {
  const { client, storePath, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'owner_account',
      fullName: 'Owner Account',
      email: 'oladoyeheritage445@gmail.com',
    });
    const member = await signupUser(client, {
      username: 'trial_member',
      fullName: 'Trial Member',
      email: 'trial@example.com',
    });
    const stranger = await signupUser(client, {
      username: 'normal_member',
      fullName: 'Normal Member',
      email: 'normal@example.com',
    });

    const forbidden = await client.request('PATCH', '/api/owner/self-entitlements', {
      token: stranger.token,
      body: { unlimitedCreditsEnabled: true },
    });
    assert.equal(forbidden.status, 403);

    const unlimitedOn = await client.request<{
      unlimitedCreditsEnabled: boolean;
    }>('PATCH', '/api/owner/self-entitlements', {
      token: owner.token,
      body: { unlimitedCreditsEnabled: true },
    });
    assert.equal(unlimitedOn.status, 200);
    assert.equal(unlimitedOn.data.unlimitedCreditsEnabled, true);

    const ownerCard = await client.request<{ card: { id: string } }>(
      'POST',
      '/api/cards',
      {
        token: owner.token,
        body: { quote: 'Owner unlimited mode', author: '@owner_account' },
      }
    );
    assert.equal(ownerCard.status, 201);
    const afterOwnerCard = await client.request<{
      balance: number;
      unlimitedCreditsEnabled: boolean;
      transactions: Array<{ type: string; amount: number; metadata?: Record<string, unknown> }>;
    }>('GET', '/api/credits/summary', { token: owner.token });
    assert.equal(afterOwnerCard.data.balance, 30);
    assert.equal(afterOwnerCard.data.unlimitedCreditsEnabled, true);
    assert.equal(
      afterOwnerCard.data.transactions.find(
        (transaction) => transaction.type === 'card_create'
      )?.amount,
      0
    );

    const turnUnlimitedOff = await client.request(
      'PATCH',
      '/api/owner/self-entitlements',
      { token: owner.token, body: { unlimitedCreditsEnabled: false } }
    );
    assert.equal(turnUnlimitedOff.status, 200);
    const ownerBalanceReset = await client.request(
      'POST',
      '/api/owner/credits/adjust',
      {
        token: owner.token,
        body: { username: 'owner_account', delta: -30, reason: 'Test balance reset' },
      }
    );
    assert.equal(ownerBalanceReset.status, 200);
    const blockedOwnerCard = await client.request('POST', '/api/cards', {
      token: owner.token,
      body: { quote: 'Must respect normal balance when disabled' },
    });
    assert.equal(blockedOwnerCard.status, 402);
    await client.request('PATCH', '/api/owner/self-entitlements', {
      token: owner.token,
      body: { unlimitedCreditsEnabled: true },
    });
    const ownerCardAtZero = await client.request('POST', '/api/cards', {
      token: owner.token,
      body: { quote: 'Unlimited mode works at zero balance' },
    });
    assert.equal(ownerCardAtZero.status, 201);
    const zeroBalanceSummary = await client.request<{ balance: number }>(
      'GET',
      '/api/credits/summary',
      { token: owner.token }
    );
    assert.equal(zeroBalanceSummary.data.balance, 0);

    const ownerPlanPro = await client.request<{ plan: string }>(
      'PATCH',
      '/api/owner/self-entitlements',
      { token: owner.token, body: { plan: 'pro' } }
    );
    assert.equal(ownerPlanPro.status, 200);
    assert.equal(ownerPlanPro.data.plan, 'pro');
    const ownerSession = await client.request<{ user: { plan: string } }>(
      'GET',
      '/api/auth/me',
      { token: owner.token }
    );
    assert.equal(ownerSession.data.user.plan, 'pro');
    const ownerPlanStarter = await client.request<{ plan: string }>(
      'PATCH',
      '/api/owner/self-entitlements',
      { token: owner.token, body: { plan: 'starter' } }
    );
    assert.equal(ownerPlanStarter.data.plan, 'starter');

    const targetedTrial = await client.request<{ affectedUsers: number }>(
      'POST',
      '/api/owner/pro-trials',
      {
        token: owner.token,
        body: { target: 'users', days: 3, identifiers: ['trial@example.com'] },
      }
    );
    assert.equal(targetedTrial.status, 200);
    assert.equal(targetedTrial.data.affectedUsers, 1);
    const memberSession = await client.request<{
      user: { plan: string; proTrialExpiresAtMs: number };
    }>('GET', '/api/auth/me', { token: member.token });
    assert.equal(memberSession.data.user.plan, 'pro');
    assert.ok(memberSession.data.user.proTrialExpiresAtMs > Date.now());
    const storeWithActiveTrial = JSON.parse(await fs.readFile(storePath, 'utf8')) as {
      users: Array<Record<string, unknown>>;
    };
    const trialMemberRecord = storeWithActiveTrial.users.find(
      (user) => user.id === member.user.id
    );
    assert.ok(trialMemberRecord);
    trialMemberRecord.proTrialExpiresAtMs = Date.now() - 1;
    await fs.writeFile(storePath, JSON.stringify(storeWithActiveTrial), 'utf8');
    const expiredTrialSession = await client.request<{ user: { plan: string } }>(
      'GET',
      '/api/auth/me',
      { token: member.token }
    );
    assert.equal(expiredTrialSession.data.user.plan, 'starter');

    const globalTrial = await client.request<{ affectedUsers: number }>(
      'POST',
      '/api/owner/pro-trials',
      { token: owner.token, body: { target: 'all', days: 2 } }
    );
    assert.equal(globalTrial.status, 200);
    assert.ok(globalTrial.data.affectedUsers >= 2);
    const futureMember = await signupUser(client, {
      username: 'future_trial_member',
      fullName: 'Future Trial Member',
      email: 'future-trial@example.com',
    });
    const futureMemberSession = await client.request<{ user: { plan: string } }>(
      'GET',
      '/api/auth/me',
      { token: futureMember.token }
    );
    assert.equal(futureMemberSession.data.user.plan, 'pro');

    const announcement = await client.request<{ recipientCount: number }>(
      'POST',
      '/api/owner/announcements',
      {
        token: owner.token,
        body: {
          target: 'users',
          identifiers: ['trial_member'],
          title: 'New feature',
          message: 'A new feature is now available.',
        },
      }
    );
    assert.equal(announcement.status, 201);
    assert.equal(announcement.data.recipientCount, 1);
    const memberCredits = await client.request<{
      notifications: Array<{ title: string; message: string }>;
    }>('GET', '/api/credits/summary', { token: member.token });
    assert.ok(
      memberCredits.data.notifications.some(
        (notification) => notification.title === 'New feature'
      )
    );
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

    const publicCode = await client.request<{ codes: Array<{ id: string; code: string }> }>(
      'POST',
      '/api/owner/redeem-codes',
      {
        token: owner.token,
        body: {
          code: 'PUBLIC-WELCOME',
          creditReward: 12,
          maxUses: 3,
          maxUsesPerUser: 1,
          isPublic: true,
          note: 'Public launch offer',
        },
      }
    );
    assert.equal(publicCode.status, 201);

    const availableBeforeRedeem = await client.request<{
      codes: Array<Record<string, unknown>>;
    }>('GET', '/api/credits/available-codes', { token: member.token });
    assert.equal(availableBeforeRedeem.status, 200);
    assert.deepEqual(
      availableBeforeRedeem.data.codes.map((code) => code.code),
      ['PUBLIC-WELCOME']
    );
    assert.deepEqual(
      Object.keys(availableBeforeRedeem.data.codes[0]).sort(),
      ['code', 'createdAtMs', 'creditReward', 'expiresAtMs', 'id', 'note'].sort()
    );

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

    const redeemPublicCode = await client.request('POST', '/api/credits/redeem', {
      token: member.token,
      body: { code: 'PUBLIC-WELCOME', idempotencyKey: 'rdm_public' },
    });
    assert.equal(redeemPublicCode.status, 200);
    const availableAfterRedeem = await client.request<{
      codes: Array<{ code: string }>;
    }>('GET', '/api/credits/available-codes', { token: member.token });
    assert.equal(availableAfterRedeem.data.codes.length, 0);

    const idempotentRedeem = await client.request<{
      deduplicated: boolean;
      summary: { balance: number };
    }>('POST', '/api/credits/redeem', {
      token: member.token,
      body: { code: 'SHIP-25', idempotencyKey: 'rdm_same' },
    });
    assert.equal(idempotentRedeem.status, 200);
    assert.equal(idempotentRedeem.data.deduplicated, true);
    assert.equal(idempotentRedeem.data.summary.balance, 67);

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
    assert.equal(adj.data.balance, 62);

    const cfgPatch = await client.request<{
      config: {
        proRetentionDays: number | null;
        proStorageLimit: number;
        starterSavedCardLimit: number;
        cardCreateCost: number;
        creditPurchasesEnabled: boolean;
      };
    }>('PATCH', '/api/owner/platform-config', {
      token: owner.token,
      body: {
        proRetentionDays: 365,
        proStorageLimit: 750,
        starterSavedCardLimit: 60,
        cardCreateCost: 4,
        creditPurchasesEnabled: false,
      },
    });
    assert.equal(cfgPatch.status, 200);
    assert.equal(cfgPatch.data.config.proRetentionDays, 365);
    assert.equal(cfgPatch.data.config.proStorageLimit, 750);
    assert.equal(cfgPatch.data.config.starterSavedCardLimit, 60);
    assert.equal(cfgPatch.data.config.cardCreateCost, 4);

    const starterCard = await client.request<{
      creditSummary: { balance: number };
    }>('POST', '/api/cards', {
      token: member.token,
      body: { quote: 'Admin-configured card cost', author: 'Creator' },
    });
    assert.equal(starterCard.status, 201);
    assert.equal(starterCard.data.creditSummary.balance, 58);

    const starterLimitPatch = await client.request(
      'PATCH',
      '/api/owner/platform-config',
      { token: owner.token, body: { starterSavedCardLimit: 1 } }
    );
    assert.equal(starterLimitPatch.status, 200);
    const overLimitCard = await client.request<{ error: string }>('POST', '/api/cards', {
      token: member.token,
      body: { quote: 'Over the configured limit', author: 'Creator' },
    });
    assert.equal(overLimitCard.status, 403);
    assert.match(overLimitCard.data.error, /up to 1 saved cards/);

    const invalidStarterLimit = await client.request<{ error: string }>(
      'PATCH',
      '/api/owner/platform-config',
      { token: owner.token, body: { starterSavedCardLimit: 0 } }
    );
    assert.equal(invalidStarterLimit.status, 400);

    const forbiddenDelete = await client.request(
      'DELETE',
      '/api/owner/redeem-codes',
      { token: member.token, body: { all: true } }
    );
    assert.equal(forbiddenDelete.status, 403);

    const deleteOne = await client.request<{ deletedCount: number }>(
      'DELETE',
      '/api/owner/redeem-codes',
      { token: owner.token, body: { ids: [batchCreate.data.codes[1].id] } }
    );
    assert.equal(deleteOne.status, 200);
    assert.equal(deleteOne.data.deletedCount, 1);

    const deleteAll = await client.request<{ deletedCount: number }>(
      'DELETE',
      '/api/owner/redeem-codes',
      { token: owner.token, body: { all: true } }
    );
    assert.equal(deleteAll.status, 200);
    assert.ok(deleteAll.data.deletedCount > 0);
    const codesAfterDelete = await client.request<{
      codes: unknown[];
      attempts: Array<{ codeEntered: string }>;
    }>('GET', '/api/owner/redeem-codes', { token: owner.token });
    assert.equal(codesAfterDelete.data.codes.length, 0);
    assert.ok(codesAfterDelete.data.attempts.some((attempt) => attempt.codeEntered === 'SHIP-25'));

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

test('Targeted and global Pro trial users can create, update, duplicate, and restore Pro cards', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'trial_owner',
      fullName: 'Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const member = await signupUser(client, {
      username: 'targeted_trial_user',
      fullName: 'Targeted Trial User',
      email: 'targeted@example.com',
    });

    // Starter user without trial is blocked from Pro theme card creation
    const blocked = await client.request('POST', '/api/cards', {
      token: member.token,
      body: {
        quote: 'Starter blocked card',
        author: 'Targeted Trial User',
        theme: 'pro-emerald-atelier',
        font: 'fraunces',
      },
    });
    assert.equal(blocked.status, 403);

    // Grant targeted 5-day trial
    const grantTargeted = await client.request('POST', '/api/owner/pro-trials', {
      token: owner.token,
      body: { target: 'users', days: 5, identifiers: ['targeted_trial_user'] },
    });
    assert.equal(grantTargeted.status, 200);

    const created = await client.request<{
      card: { id: string; proTrialExpiresAtMs?: number; expiresAtMs: number | null };
    }>('POST', '/api/cards', {
      token: member.token,
      body: {
        quote: 'Pro trial created card',
        author: 'Targeted Trial User',
        theme: 'pro-emerald-atelier',
        font: 'fraunces',
        layout: { textAlign: 'right', accentStyle: 'quotes' },
      },
    });
    assert.equal(created.status, 201);
    assert.ok((created.data.card.proTrialExpiresAtMs ?? 0) > Date.now());
    assert.equal(created.data.card.expiresAtMs, null);

    const updated = await client.request<{
      card: { versions: Array<{ versionId: string }> };
    }>('PUT', `/api/cards/${created.data.card.id}`, {
      token: member.token,
      body: {
        quote: 'Pro trial updated card',
        theme: 'pro-obsidian-brass',
        font: 'cormorant',
      },
    });
    assert.equal(updated.status, 200);
    assert.ok(updated.data.card.versions.length >= 1);

    const duplicated = await client.request<{ card: { id: string; proTrialExpiresAtMs?: number } }>(
      'POST',
      `/api/cards/${created.data.card.id}/duplicate`,
      { token: member.token, body: {} }
    );
    assert.equal(duplicated.status, 201);
    assert.ok((duplicated.data.card.proTrialExpiresAtMs ?? 0) > Date.now());

    const restored = await client.request('POST', `/api/cards/${created.data.card.id}/restore-version`, {
      token: member.token,
      body: { versionId: updated.data.card.versions[0].versionId },
    });
    assert.equal(restored.status, 200);

    // Grant all-users global trial and verify a brand-new sign-up immediately inherits Pro card creation
    const grantGlobal = await client.request('POST', '/api/owner/pro-trials', {
      token: owner.token,
      body: { target: 'all', days: 4 },
    });
    assert.equal(grantGlobal.status, 200);

    const newcomer = await signupUser(client, {
      username: 'global_trial_newcomer',
      fullName: 'Global Trial Newcomer',
      email: 'newcomer-trial@example.com',
    });
    assert.equal(newcomer.user.plan, 'pro');

    const newcomerCard = await client.request<{ card: { id: string; proTrialExpiresAtMs?: number } }>(
      'POST',
      '/api/cards',
      {
        token: newcomer.token,
        body: {
          quote: 'Global trial newcomer Pro card',
          author: 'Global Trial Newcomer',
          theme: 'pro-nordic-frost',
          font: 'bricolage',
        },
      }
    );
    assert.equal(newcomerCard.status, 201);
    assert.ok((newcomerCard.data.card.proTrialExpiresAtMs ?? 0) > Date.now());
  } finally {
    await cleanup();
  }
});

