import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import { applyUserPlanChange, DAY_MS, processCardRetention } from '../server/retentionService.ts';
import type { StoreData } from '../server/storeTypes.ts';

interface TestClient {
  baseUrl: string;
  storePath: string;
  close: () => Promise<void>;
  request: <T = Record<string, unknown>>(
    method: string,
    urlPath: string,
    options?: {
      token?: string;
      body?: unknown;
      rawBody?: string;
      contentType?: string;
    }
  ) => Promise<{ status: number; contentType: string; text: string; data: T }>;
}

async function createTestServer(): Promise<{
  client: TestClient;
  cleanup: () => Promise<void>;
}> {
  const tempDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'logtocard-platform-test-')
  );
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
    storePath,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
    async request<T = Record<string, unknown>>(
      method: string,
      urlPath: string,
      options?: {
        token?: string;
        body?: unknown;
        rawBody?: string;
        contentType?: string;
      }
    ) {
      const headers: Record<string, string> = {};
      if (options?.token) headers.Authorization = `Bearer ${options.token}`;
      let payload: string | undefined;
      if (options?.rawBody !== undefined) {
        headers['Content-Type'] = options.contentType || 'application/json';
        payload = options.rawBody;
      } else if (options?.body !== undefined) {
        headers['Content-Type'] = options.contentType || 'application/json';
        payload = JSON.stringify(options.body);
      }

      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: payload,
      });
      const text = await res.text();
      const contentType = res.headers.get('content-type') || '';
      let data = {} as T;
      if (text && contentType.includes('application/json')) {
        data = JSON.parse(text) as T;
      }
      return { status: res.status, contentType, text, data };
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
    user: { id: string; username: string; creditsBalance: number; plan: string };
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
  assert.equal(
    res.status,
    201,
    `Expected 201 signup, got ${res.status}: ${res.data.error}`
  );
  return res.data;
}

test('Initial 30-day expiry, official exemption, +30d renewal, idempotency, and 402 low-balance guard', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const alice = await signupUser(client, {
      username: 'ret_alice',
      fullName: 'Retention Alice',
      email: 'ret_alice@example.com',
    });

    // Official changelog cards seeded in explore must have no expiration
    const explore = await client.request<{
      cards: Array<{ ownerUsername?: string; expiresAtMs?: number | null }>;
    }>('GET', '/api/explore');
    assert.equal(explore.status, 200);
    const official = explore.data.cards.find((c) => c.ownerUsername === 'logtocard');
    assert.ok(official, 'Expected seeded @logtocard card');
    assert.equal(official.expiresAtMs ?? null, null);

    // Newly created Free card starts with 30-day retention
    const beforeCreate = Date.now();
    const created = await client.request<{
      card: { id: string; expiresAtMs: number | null; retentionDays: number | null };
      creditSummary: { balance: number };
    }>('POST', '/api/cards', {
      token: alice.token,
      body: {
        quote: 'Retain my quote for thirty days',
        author: '@ret_alice',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        idempotencyKey: 'ret_create_1',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.card.retentionDays, 30);
    assert.ok(typeof created.data.card.expiresAtMs === 'number');
    assert.ok(created.data.card.expiresAtMs >= beforeCreate + 29 * DAY_MS);
    assert.equal(created.data.creditSummary.balance, 28);

    // Renew +30d deducts 2 credits and deduplicates on matching idempotencyKey
    const firstExpiry = created.data.card.expiresAtMs!;
    const renew1 = await client.request<{
      card: { expiresAtMs: number; retentionDays: number };
      creditSummary: { balance: number };
      deduplicated: boolean;
    }>('POST', `/api/cards/${created.data.card.id}/renew`, {
      token: alice.token,
      body: { idempotencyKey: 'rnw_key_1' },
    });
    assert.equal(renew1.status, 200);
    assert.equal(renew1.data.deduplicated, false);
    assert.equal(renew1.data.creditSummary.balance, 26);
    assert.ok(renew1.data.card.expiresAtMs >= firstExpiry + 29 * DAY_MS);

    const renewDup = await client.request<{
      creditSummary: { balance: number };
      deduplicated: boolean;
    }>('POST', `/api/cards/${created.data.card.id}/renew`, {
      token: alice.token,
      body: { idempotencyKey: 'rnw_key_1' },
    });
    assert.equal(renewDup.status, 200);
    assert.equal(renewDup.data.deduplicated, true);
    assert.equal(renewDup.data.creditSummary.balance, 26);

    // Burn remaining 26 credits and confirm renewal fails with 402
    const burn = await client.request('POST', '/api/credits/remove', {
      token: alice.token,
      body: { amount: 26, confirmed: true, idempotencyKey: 'burn_all_26' },
    });
    assert.equal(burn.status, 200);

    const lowRenew = await client.request<{ error: string }>(
      'POST',
      `/api/cards/${created.data.card.id}/renew`,
      {
        token: alice.token,
        body: { idempotencyKey: 'rnw_key_low' },
      }
    );
    assert.equal(lowRenew.status, 402);
  } finally {
    await cleanup();
  }
});

test('processCardRetention triggers non-duplicate [7, 3, 1] warnings, custom warning config, and expired cleanup', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'ret_owner',
      fullName: 'Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const bob = await signupUser(client, {
      username: 'ret_bob',
      fullName: 'Bob',
      email: 'ret_bob@example.com',
    });

    // Configure custom warning schedule [10, 2]
    const cfgRes = await client.request('PATCH', '/api/owner/platform-config', {
      token: owner.token,
      body: {
        retentionWarningDays: [10, 2],
        autoDeleteExpiredCards: true,
      },
    });
    assert.equal(cfgRes.status, 200);

    const cardRes = await client.request<{ card: { id: string } }>(
      'POST',
      '/api/cards',
      {
        token: bob.token,
        body: { quote: 'Expiring soon card', author: '@ret_bob' },
      }
    );
    assert.equal(cardRes.status, 201);
    const cardId = cardRes.data.card.id;

    // Directly simulate approaching 9d left and expired states against the store helper
    const raw = await fs.readFile(client.storePath, 'utf8');
    const store = JSON.parse(raw) as StoreData;
    const now = Date.now();
    const targetCard = store.cards.find((c) => c.id === cardId)!;
    targetCard.expiresAtMs = now + 9 * DAY_MS;

    const pass1 = processCardRetention(store, { now });
    assert.equal(pass1.warningsSent, 1);
    assert.deepEqual(targetCard.expirationWarningsSent, [10]);

    // Running again at same timestamp must NOT duplicate notification
    const pass1Dup = processCardRetention(store, { now });
    assert.equal(pass1Dup.warningsSent, 0);

    // At 36h left, triggers threshold 2 without re-sending 10
    targetCard.expiresAtMs = now + Math.round(1.5 * DAY_MS);
    const pass2 = processCardRetention(store, { now });
    assert.equal(pass2.warningsSent, 1);
    assert.deepEqual(targetCard.expirationWarningsSent, [10, 2]);

    // Once expired, auto-delete removes the card and emits deletion notice
    targetCard.expiresAtMs = now - 1000;
    const pass3 = processCardRetention(store, { now });
    assert.equal(pass3.deletedCards.length, 1);
    assert.equal(pass3.deletedCards[0].id, cardId);
    assert.equal(store.cards.some((c) => c.id === cardId), false);
    assert.ok(
      store.notifications.some(
        (n) => n.userId === bob.user.id && n.title === 'Expired card removed'
      )
    );
  } finally {
    await cleanup();
  }
});

test('scheduled and manual cleanup track failures and restrict cleanup logs and retries to the owner', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'cleanup_owner',
      fullName: 'Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const bob = await signupUser(client, {
      username: 'cleanup_bob',
      fullName: 'Bob',
      email: 'cleanup_bob@example.com',
    });

    const config = await client.request('PATCH', '/api/owner/platform-config', {
      token: owner.token,
      body: { autoDeleteExpiredCards: true },
    });
    assert.equal(config.status, 200);

    const created = await client.request<{ card: { id: string } }>(
      'POST',
      '/api/cards',
      {
        token: bob.token,
        body: { quote: 'Expired cleanup card', author: '@cleanup_bob' },
      }
    );
    assert.equal(created.status, 201);

    const raw = await fs.readFile(client.storePath, 'utf8');
    const store = JSON.parse(raw) as StoreData;
    const card = store.cards.find((item) => item.id === created.data.card.id)!;
    card.expiresAtMs = Date.now() - 1;
    card.imageKey = 'cards/unrelated-owner/image.png';
    await fs.writeFile(client.storePath, JSON.stringify(store), 'utf8');

    const cards = await client.request('GET', '/api/cards', { token: bob.token });
    assert.equal(cards.status, 200);

    const deniedLog = await client.request('GET', '/api/owner/retention/cleanup', {
      token: bob.token,
    });
    assert.equal(deniedLog.status, 403);

    const log = await client.request<{
      jobs: Array<{
        id: string;
        status: string;
        attempts: number;
        lastError?: string;
      }>;
    }>('GET', '/api/owner/retention/cleanup', { token: owner.token });
    assert.equal(log.status, 200);
    assert.equal(log.data.jobs.length, 1);
    assert.equal(log.data.jobs[0].status, 'failed');
    assert.equal(log.data.jobs[0].attempts, 1);
    assert.match(log.data.jobs[0].lastError || '', /does not belong/);

    const deniedRetry = await client.request(
      'POST',
      `/api/owner/retention/cleanup/${log.data.jobs[0].id}/retry`,
      { token: bob.token }
    );
    assert.equal(deniedRetry.status, 403);

    const retry = await client.request<{ job: { status: string; attempts: number } }>(
      'POST',
      `/api/owner/retention/cleanup/${log.data.jobs[0].id}/retry`,
      { token: owner.token }
    );
    assert.equal(retry.status, 200);
    assert.equal(retry.data.job.status, 'failed');
    assert.equal(retry.data.job.attempts, 1);

    const manualCard = await client.request<{ card: { id: string } }>(
      'POST',
      '/api/cards',
      {
        token: bob.token,
        body: { quote: 'Manually deleted card', author: '@cleanup_bob' },
      }
    );
    assert.equal(manualCard.status, 201);

    const currentRaw = await fs.readFile(client.storePath, 'utf8');
    const currentStore = JSON.parse(currentRaw) as StoreData;
    const cardToDelete = currentStore.cards.find(
      (item) => item.id === manualCard.data.card.id
    )!;
    cardToDelete.imageKey = 'cards/unrelated-owner/manual.png';
    await fs.writeFile(client.storePath, JSON.stringify(currentStore), 'utf8');

    const deletion = await client.request<{
      deleted: boolean;
      cleanupPending: boolean;
      cleanupStatus: string;
    }>('DELETE', `/api/cards/${manualCard.data.card.id}`, { token: bob.token });
    assert.equal(deletion.status, 202);
    assert.equal(deletion.data.deleted, true);
    assert.equal(deletion.data.cleanupPending, true);
    assert.equal(deletion.data.cleanupStatus, 'failed');

    const afterDelete = JSON.parse(
      await fs.readFile(client.storePath, 'utf8')
    ) as StoreData;
    assert.equal(
      afterDelete.cards.some((item) => item.id === manualCard.data.card.id),
      false
    );
    assert.equal(
      afterDelete.retentionCleanupJobs.some(
        (job) => job.cardId === manualCard.data.card.id && job.status === 'failed'
      ),
      true
    );
  } finally {
    await cleanup();
  }
});

test('Pro tier enforcement on create/update/duplicate and owner Pro config allocation', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'tier_owner',
      fullName: 'Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const starter = await signupUser(client, {
      username: 'tier_starter',
      fullName: 'Starter User',
      email: 'starter_tier@example.com',
    });

    // Owner configures Pro credit allocation = 100, retention = 365 days, storage = 750
    const cfg = await client.request('PATCH', '/api/owner/platform-config', {
      token: owner.token,
      body: {
        proCreditAllocation: 100,
        proRetentionDays: 365,
        proStorageLimit: 750,
      },
    });
    assert.equal(cfg.status, 200);

    // Starter tries to create with Pro theme -> 403
    const proThemeCreate = await client.request<{ error: string }>(
      'POST',
      '/api/cards',
      {
        token: starter.token,
        body: {
          quote: 'Blocked pro theme',
          theme: 'pro-obsidian-brass',
        },
      }
    );
    assert.equal(proThemeCreate.status, 403);

    // Starter tries to create with Pro layout right alignment -> 403
    const proAlignCreate = await client.request<{ error: string }>(
      'POST',
      '/api/cards',
      {
        token: starter.token,
        body: {
          quote: 'Blocked pro alignment',
          layout: { textAlign: 'right' },
        },
      }
    );
    assert.equal(proAlignCreate.status, 403);

    // Starter creates valid card, then tries PUT with Pro font -> 403
    const okCreate = await client.request<{ card: { id: string } }>(
      'POST',
      '/api/cards',
      {
        token: starter.token,
        body: {
          quote: 'Core free card',
          theme: 'midnight-dark',
          font: 'sans',
        },
      }
    );
    assert.equal(okCreate.status, 201);

    const proFontPut = await client.request<{ error: string }>(
      'PUT',
      `/api/cards/${okCreate.data.card.id}`,
      {
        token: starter.token,
        body: {
          font: 'fraunces',
        },
      }
    );
    assert.equal(proFontPut.status, 403);

    // Regular users cannot self-upgrade through /api/workspace.
    const deniedUpgrade = await client.request<{
      user: {
        plan: string;
        storageLimit: number;
        creditsBalance: number;
      };
    }>('POST', '/api/workspace', {
      token: starter.token,
      body: { plan: 'pro', customWatermark: 'studio.starter' },
    });
    assert.equal(deniedUpgrade.status, 200);
    assert.equal(deniedUpgrade.data.user.plan, 'starter');
    assert.equal(deniedUpgrade.data.user.storageLimit, 100);
    assert.equal(deniedUpgrade.data.user.creditsBalance, 28);

    const ownerUpgrade = await client.request<{
      user: { plan: string; storageLimit: number; creditsBalance: number };
    }>('POST', '/api/workspace', {
      token: owner.token,
      body: { plan: 'pro' },
    });
    assert.equal(ownerUpgrade.status, 200);
    assert.equal(ownerUpgrade.data.user.plan, 'pro');
    assert.equal(ownerUpgrade.data.user.storageLimit, 750);
    assert.equal(ownerUpgrade.data.user.creditsBalance, 130);

    // Saving Pro again must NOT grant the 100 Pro allocation twice.
    const ownerUpgradeAgain = await client.request<{
      user: { creditsBalance: number };
    }>('POST', '/api/workspace', {
      token: owner.token,
      body: { plan: 'pro' },
    });
    assert.equal(ownerUpgradeAgain.status, 200);
    assert.equal(ownerUpgradeAgain.data.user.creditsBalance, 130);

    // Now Pro font & Pro theme & 365-day retention succeed
    const proCard = await client.request<{
      card: { id: string; theme: string; retentionDays: number | null };
    }>('POST', '/api/cards', {
      token: owner.token,
      body: {
        quote: 'Pro atelier card',
        theme: 'pro-obsidian-brass',
        font: 'fraunces',
        layout: { textAlign: 'right' },
      },
    });
    assert.equal(proCard.status, 201);
    assert.equal(proCard.data.card.theme, 'pro-obsidian-brass');
    assert.equal(proCard.data.card.retentionDays, 365);
  } finally {
    await cleanup();
  }
});

test('SVG upload sanitization, safe sandbox serving headers, and rejection of unsafe XML/DOCTYPE', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const user = await signupUser(client, {
      username: 'svg_creator',
      fullName: 'SVG Creator',
      email: 'svg@example.com',
    });

    const dirtySvg = `<svg viewBox="0 0 64 64"><script>alert(1)</script><foreignObject><div>xss</div></foreignObject><circle cx="32" cy="32" r="24" fill="#111" onload="alert(2)" /></svg>`;
    const encodedDirty = `data:image/svg+xml;base64,${Buffer.from(dirtySvg, 'utf8').toString('base64')}`;

    const upRes = await client.request<{
      assetKey: string;
      assetUrl: string;
      storage: string;
    }>('POST', '/api/media/upload-asset', {
      token: user.token,
      body: { imageBase64: encodedDirty },
    });
    assert.equal(upRes.status, 201);
    assert.ok(upRes.data.assetKey.endsWith('.svg'));
    assert.ok(upRes.data.assetUrl.endsWith('.svg'));

    const assetFetch = await fetch(`${client.baseUrl}${upRes.data.assetUrl}`);
    assert.equal(assetFetch.status, 200);
    assert.ok(
      (assetFetch.headers.get('content-type') || '').includes('image/svg+xml')
    );
    assert.equal(assetFetch.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(
      (assetFetch.headers.get('content-security-policy') || '').includes('sandbox')
    );
    const servedSvg = await assetFetch.text();
    assert.equal(servedSvg.includes('<script'), false);
    assert.equal(servedSvg.includes('foreignObject'), false);
    assert.equal(servedSvg.includes('onload='), false);
    assert.ok(servedSvg.includes('<circle'));

    // Reject SVG with <!ENTITY / <!DOCTYPE declarations
    const xxeSvg = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg viewBox="0 0 10 10"><text>&xxe;</text></svg>`;
    const xxeRes = await client.request<{ error: string }>(
      'POST',
      '/api/media/upload-asset',
      {
        token: user.token,
        body: {
          imageBase64: `data:image/svg+xml;base64,${Buffer.from(xxeSvg, 'utf8').toString('base64')}`,
        },
      }
    );
    assert.equal(xxeRes.status, 400);
  } finally {
    await cleanup();
  }
});

test('Team folder isolation and strict Viewer RBAC even if viewer created the card earlier', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const teamOwner = await signupUser(client, {
      username: 'team_lead',
      fullName: 'Team Lead',
      email: 'team_lead@example.com',
    });
    {
      const raw = await fs.readFile(client.storePath, 'utf8');
      const store = JSON.parse(raw) as StoreData;
      const u = store.users.find((x) => x.id === teamOwner.user.id)!;
      applyUserPlanChange(store, u, 'business');
      await fs.writeFile(client.storePath, JSON.stringify(store, null, 2), 'utf8');
    }
    const teammate = await signupUser(client, {
      username: 'team_mate',
      fullName: 'Team Mate',
      email: 'team_mate@example.com',
    });
    const outsider = await signupUser(client, {
      username: 'team_outsider',
      fullName: 'Outsider',
      email: 'team_outsider@example.com',
    });

    const teamRes = await client.request<{ team: { id: string } }>(
      'POST',
      '/api/teams',
      {
        token: teamOwner.token,
        body: { name: 'Editorial Desk' },
      }
    );
    assert.equal(teamRes.status, 201);
    const teamId = teamRes.data.team.id;

    // Non-member cannot list team folders
    const leakRes = await client.request<{ error: string }>(
      'GET',
      `/api/folders?teamId=${encodeURIComponent(teamId)}`,
      { token: outsider.token }
    );
    assert.equal(leakRes.status, 403);

    // Invite teammate as editor; teammate creates a team card
    const invEditor = await client.request(
      'POST',
      `/api/teams/${teamId}/members`,
      {
        token: teamOwner.token,
        body: { identifier: 'team_mate', role: 'editor' },
      }
    );
    assert.equal(invEditor.status, 200);

    const teamCard = await client.request<{ card: { id: string } }>(
      'POST',
      '/api/cards',
      {
        token: teammate.token,
        body: {
          quote: 'Team collaborative card',
          teamId,
        },
      }
    );
    assert.equal(teamCard.status, 201);
    const cardId = teamCard.data.card.id;

    const putCloseFriendsVisibility = await client.request(
      'PUT',
      `/api/cards/${cardId}`,
      {
        token: teamOwner.token,
        body: { visibility: 'close_friends' },
      }
    );
    assert.equal(putCloseFriendsVisibility.status, 400);
    const patchEarlyAccessVisibility = await client.request(
      'PATCH',
      `/api/cards/${cardId}`,
      {
        token: teamOwner.token,
        body: { visibility: 'early_access' },
      }
    );
    assert.equal(patchEarlyAccessVisibility.status, 400);

    // Downgrade teammate to viewer (remove & re-invite as viewer)
    await client.request(
      'DELETE',
      `/api/teams/${teamId}/members/${teammate.user.id}`,
      { token: teamOwner.token }
    );
    const invViewer = await client.request(
      'POST',
      `/api/teams/${teamId}/members`,
      {
        token: teamOwner.token,
        body: { identifier: 'team_mate', role: 'viewer' },
      }
    );
    assert.equal(invViewer.status, 200);

    // Viewer can still read team folders & cards, but CANNOT edit, patch, renew, or delete the team card
    const viewerFolders = await client.request('GET', `/api/folders?teamId=${teamId}`, {
      token: teammate.token,
    });
    assert.equal(viewerFolders.status, 200);

    const viewerPut = await client.request('PUT', `/api/cards/${cardId}`, {
      token: teammate.token,
      body: { quote: 'Should fail for downgraded viewer' },
    });
    assert.equal(viewerPut.status, 404);

    const viewerPatch = await client.request('PATCH', `/api/cards/${cardId}`, {
      token: teammate.token,
      body: { visibility: 'public' },
    });
    assert.equal(viewerPatch.status, 404);

    const viewerDelete = await client.request('DELETE', `/api/cards/${cardId}`, {
      token: teammate.token,
    });
    assert.equal(viewerDelete.status, 404);
  } finally {
    await cleanup();
  }
});

test('Team membership and Brand Kit changes notify affected members without leaking notifications', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'notify_owner',
      fullName: 'Notify Owner',
      email: 'notify_owner@example.com',
    });
    {
      const raw = await fs.readFile(client.storePath, 'utf8');
      const store = JSON.parse(raw) as StoreData;
      const u = store.users.find((x) => x.id === owner.user.id)!;
      applyUserPlanChange(store, u, 'business');
      await fs.writeFile(client.storePath, JSON.stringify(store, null, 2), 'utf8');
    }
    const member = await signupUser(client, {
      username: 'notify_member',
      fullName: 'Notify Member',
      email: 'notify_member@example.com',
    });
    const outsider = await signupUser(client, {
      username: 'notify_outsider',
      fullName: 'Notify Outsider',
      email: 'notify_outsider@example.com',
    });

    const created = await client.request<{ team: { id: string } }>('POST', '/api/teams', {
      token: owner.token,
      body: { name: 'Notification Studio' },
    });
    assert.equal(created.status, 201);
    const teamId = created.data.team.id;

    const unauthorizedInvite = await client.request<{ error: string }>(
      'POST',
      `/api/teams/${teamId}/members`,
      { token: outsider.token, body: { identifier: 'notify_member' } }
    );
    assert.equal(unauthorizedInvite.status, 403);

    const invited = await client.request('POST', `/api/teams/${teamId}/members`, {
      token: owner.token,
      body: { identifier: 'notify_member', role: 'editor' },
    });
    assert.equal(invited.status, 200);

    const memberNotifications = await client.request<{
      notifications: Array<{ id: string; type: string; title: string; referenceId?: string }>;
      unreadCount: number;
    }>('GET', '/api/notifications', { token: member.token });
    assert.equal(memberNotifications.status, 200);
    assert.equal(memberNotifications.data.unreadCount, 1);
    assert.deepEqual(
      memberNotifications.data.notifications.map(({ type, title, referenceId }) => ({
        type,
        title,
        referenceId,
      })),
      [{ type: 'team_membership', title: 'Added to Notification Studio', referenceId: teamId }]
    );

    const ownerBrandKitUpdate = await client.request('PATCH', `/api/teams/${teamId}/brand-kit`, {
      token: owner.token,
      body: { brandName: 'Shared Studio' },
    });
    assert.equal(ownerBrandKitUpdate.status, 200);
    const memberAfterBrandKit = await client.request<{
      notifications: Array<{ type: string; title: string }>;
      unreadCount: number;
    }>('GET', '/api/notifications', { token: member.token });
    assert.equal(memberAfterBrandKit.data.unreadCount, 2);
    assert.equal(memberAfterBrandKit.data.notifications[0].type, 'team_updated');

    const viewerCannotUpdateBrandKit = await client.request(
      'PATCH',
      `/api/teams/${teamId}/brand-kit`,
      { token: outsider.token, body: { brandName: 'Unauthorized' } }
    );
    assert.equal(viewerCannotUpdateBrandKit.status, 403);

    const unauthorizedRemoval = await client.request(
      'DELETE',
      `/api/teams/${teamId}/members/${member.user.id}`,
      { token: outsider.token }
    );
    assert.equal(unauthorizedRemoval.status, 403);

    const removed = await client.request('DELETE', `/api/teams/${teamId}/members/${member.user.id}`, {
      token: owner.token,
    });
    assert.equal(removed.status, 200);
    const memberAfterRemoval = await client.request<{
      notifications: Array<{ id: string; type: string; title: string; message: string }>;
      unreadCount: number;
    }>('GET', '/api/notifications', { token: member.token });
    assert.equal(memberAfterRemoval.data.unreadCount, 3);
    assert.equal(memberAfterRemoval.data.notifications[0].type, 'team_membership');
    assert.equal(memberAfterRemoval.data.notifications[0].title, 'Removed from Notification Studio');
    assert.match(memberAfterRemoval.data.notifications[0].message, /Notify Owner removed you/);

    const outsiderNotifications = await client.request<{
      notifications: Array<{ userId: string }>;
    }>('GET', '/api/notifications', { token: outsider.token });
    assert.equal(outsiderNotifications.data.notifications.length, 0);

    const memberNoticeId = memberAfterRemoval.data.notifications[0].id;
    const outsiderMarkRead = await client.request<{ notifications: Array<{ read?: boolean }> }>(
      'POST',
      '/api/notifications/mark-read',
      { token: outsider.token, body: { notificationId: memberNoticeId } }
    );
    assert.equal(outsiderMarkRead.status, 200);
    const memberStillUnread = await client.request<{ unreadCount: number }>(
      'GET',
      '/api/notifications',
      { token: member.token }
    );
    assert.equal(memberStillUnread.data.unreadCount, 3);
  } finally {
    await cleanup();
  }
});

test('Malformed JSON bodies and unknown /api routes always return structured JSON errors', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const badJson = await client.request<{ error: string }>(
      'POST',
      '/api/auth/signin',
      {
        rawBody: '{"identifier": "broken',
        contentType: 'application/json',
      }
    );
    assert.equal(badJson.status, 400);
    assert.ok(badJson.contentType.includes('application/json'));
    assert.equal(typeof badJson.data.error, 'string');

    const notFound = await client.request<{ error: string }>(
      'GET',
      '/api/non-existent-route'
    );
    assert.equal(notFound.status, 404);
    assert.ok(notFound.contentType.includes('application/json'));
    assert.equal(typeof notFound.data.error, 'string');

    // Non-JSON / empty body POST must return structured 400 validation error, never 500 TypeError
    const emptyFormRes = await client.request<{ error: string }>(
      'POST',
      '/api/auth/signup',
      {
        rawBody: '',
        contentType: 'text/plain',
      }
    );
    assert.equal(emptyFormRes.status, 400);
    assert.ok(emptyFormRes.contentType.includes('application/json'));
    assert.equal(typeof emptyFormRes.data.error, 'string');

    // Explore & Changelogs never expose r2.cloudflarestorage.com or internal inbox terms
    const explore = await client.request<{
      cards: Array<{ quote: string; imageUrl?: string }>;
    }>('GET', '/api/explore');
    assert.equal(explore.status, 200);
    for (const card of explore.data.cards) {
      assert.equal((card.imageUrl || '').includes('r2.cloudflarestorage.com'), false);
      assert.equal(/founder inbox/i.test(card.quote), false);
    }
  } finally {
    await cleanup();
  }
});

test('Public signed-in scratch cards appear in Explore & Creator Profiles and /embed/* allows iframe framing', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const creator = await signupUser(client, {
      username: 'scratch_maker',
      fullName: 'Scratch Maker',
      email: 'scratch_maker@example.com',
    });

    // Guest public scratch card (should NOT appear in Explore or Creator Profiles)
    const guestPublic = await client.request<{ scratchCard: { id: string } }>(
      'POST',
      '/api/scratch',
      {
        body: {
          coverPrompt: 'Guest scratch',
          revealMessage: 'Guest secret',
          visibility: 'public',
          theme: 'midnight-dark',
          font: 'sans',
        },
      }
    );
    assert.equal(guestPublic.status, 201);

    // Signed-in private scratch card (should NOT appear in Explore or Creator Profiles)
    const userPrivate = await client.request<{ scratchCard: { id: string } }>(
      'POST',
      '/api/scratch',
      {
        token: creator.token,
        body: {
          coverPrompt: 'Private scratch',
          revealMessage: 'Private secret',
          visibility: 'private',
          theme: 'midnight-dark',
          font: 'sans',
        },
      }
    );
    assert.equal(userPrivate.status, 201);

    // Signed-in public scratch card (SHOULD appear in Explore and Creator Profiles without editKey)
    const userPublic = await client.request<{ scratchCard: { id: string } }>(
      'POST',
      '/api/scratch',
      {
        token: creator.token,
        body: {
          coverPrompt: 'Public holiday scratch',
          revealMessage: 'Holiday surprise unlocked!',
          visibility: 'public',
          theme: 'festive-crimson',
          font: 'sans',
        },
      }
    );
    assert.equal(userPublic.status, 201);

    const explore = await client.request<{
      cards: Array<{ id: string }>;
      scratchCards: Array<{ id: string; editKey?: string; ownerUsername?: string }>;
    }>('GET', '/api/explore');
    assert.equal(explore.status, 200);
    assert.ok(Array.isArray(explore.data.scratchCards));
    const foundPublic = explore.data.scratchCards.find(
      (s) => s.id === userPublic.data.scratchCard.id
    );
    assert.ok(foundPublic, 'Expected signed-in public scratch card in Explore');
    assert.equal(foundPublic.editKey, undefined);
    assert.equal(foundPublic.ownerUsername, 'scratch_maker');
    assert.equal(
      explore.data.scratchCards.some((s) => s.id === guestPublic.data.scratchCard.id),
      false
    );
    assert.equal(
      explore.data.scratchCards.some((s) => s.id === userPrivate.data.scratchCard.id),
      false
    );

    const profile = await client.request<{
      creator: { username: string; publicScratchCount?: number };
      scratchCards: Array<{ id: string; editKey?: string }>;
    }>('GET', '/api/creators/scratch_maker');
    assert.equal(profile.status, 200);
    assert.equal(profile.data.creator.publicScratchCount, 1);
    assert.equal(profile.data.scratchCards.length, 1);
    assert.equal(profile.data.scratchCards[0].id, userPublic.data.scratchCard.id);
    assert.equal(profile.data.scratchCards[0].editKey, undefined);

    const spaApp = createApiApp({ storePath: client.storePath, disableR2: true });
    spaApp.get(/.*/, (_req, res) => {
      res.status(200).send('<!doctype html>');
    });
    const spaServer = http.createServer(spaApp);
    await new Promise<void>((resolve) => spaServer.listen(0, '127.0.0.1', resolve));
    try {
      const addr = spaServer.address();
      assert.ok(addr && typeof addr !== 'string');
      const embedRes = await fetch(
        `http://127.0.0.1:${addr.port}/embed/scratch/${userPublic.data.scratchCard.id}`
      );
      assert.equal(embedRes.status, 200);
      assert.equal(embedRes.headers.get('x-frame-options'), null);
      assert.equal(embedRes.headers.get('content-security-policy'), 'frame-ancestors *');
    } finally {
      await new Promise<void>((resolve, reject) =>
        spaServer.close((err) => (err ? reject(err) : resolve()))
      );
    }
  } finally {
    await cleanup();
  }
});

test('Creator coverPhotoUrl persistence/validation and modeMeta ctaUrl sanitization', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const creator = await signupUser(client, {
      username: 'cover_tester',
      fullName: 'Cover Creator',
      email: 'cover_tester@example.com',
    });

    // Safe relative asset or HTTPS URL saves cleanly
    const validCover = 'https://cdn.kontyra.name.ng/banners/founder-banner.webp';
    const saveCover = await client.request<{
      user: { coverPhotoUrl?: string };
    }>('PATCH', '/api/account', {
      token: creator.token,
      body: { coverPhotoUrl: validCover },
    });
    assert.equal(saveCover.status, 200);
    assert.equal(saveCover.data.user.coverPhotoUrl, validCover);

    // Unsafe javascript: URL is rejected
    const unsafeCover = await client.request<{ error?: string }>('PATCH', '/api/account', {
      token: creator.token,
      body: { coverPhotoUrl: 'javascript:alert(1)' },
    });
    assert.equal(unsafeCover.status, 400);

    // Public creator profile returns coverPhotoUrl
    const profileRes = await client.request<{
      creator: { username: string; coverPhotoUrl?: string };
    }>('GET', '/api/creators/cover_tester');
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.data.creator.coverPhotoUrl, validCover);

    // Removing cover photo via empty string clears it cleanly
    const clearCover = await client.request<{
      user: { coverPhotoUrl?: string };
    }>('PATCH', '/api/account', {
      token: creator.token,
      body: { coverPhotoUrl: '' },
    });
    assert.equal(clearCover.status, 200);
    assert.equal(clearCover.data.user.coverPhotoUrl, '');

    // Card modeMeta.ctaUrl keeps safe https URL and strips javascript: scheme
    const safeCard = await client.request<{
      card: { id: string; modeMeta?: { ctaUrl?: string; ctaText?: string } };
    }>('POST', '/api/cards', {
      token: creator.token,
      body: {
        quote: 'Launch announcement card',
        visibility: 'public',
        mode: 'announcement',
        modeMeta: {
          badge: 'LAUNCH',
          ctaText: 'Create yours',
          ctaUrl: 'https://www.kontyra.name.ng/studio',
        },
      },
    });
    assert.equal(safeCard.status, 201);
    assert.equal(safeCard.data.card.modeMeta?.ctaUrl, 'https://www.kontyra.name.ng/studio');

    const unsafeCard = await client.request<{
      card: { id: string; modeMeta?: { ctaUrl?: string; ctaText?: string } };
    }>('POST', '/api/cards', {
      token: creator.token,
      body: {
        quote: 'Sanitized link test',
        mode: 'announcement',
        modeMeta: {
          ctaText: 'Tap',
          ctaUrl: 'javascript:alert(2)',
        },
      },
    });
    assert.equal(unsafeCard.status, 201);
    assert.equal(unsafeCard.data.card.modeMeta?.ctaUrl, undefined);
  } finally {
    await cleanup();
  }
});

test('Close Friends supports remix-only unlock, direct add, public roster privacy toggle, and safety reporting', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const professor = await signupUser(client, {
      username: 'professor',
      fullName: 'Professor Account',
      email: 'professor@example.com',
    });
    const rayben = await signupUser(client, {
      username: 'rayben',
      fullName: 'Rayben Personal',
      email: 'rayben@example.com',
    });
    const fan = await signupUser(client, {
      username: 'fanuser',
      fullName: 'Fan User',
      email: 'fan@example.com',
    });

    // Creator sets remix threshold to 1 (default requireRecommendation is false)
    const setRes = await client.request<{
      settings: {
        requestsEnabled: boolean;
        remixThreshold: number;
        requireRecommendation: boolean;
        showFriendsPublicly: boolean;
      };
    }>('PATCH', '/api/close-friends/settings', {
      token: professor.token,
      body: { remixThreshold: 1 },
    });
    assert.equal(setRes.status, 200);
    assert.equal(setRes.data.settings.remixThreshold, 1);
    assert.equal(setRes.data.settings.requireRecommendation, false);
    assert.equal(setRes.data.settings.showFriendsPublicly, true);

    // Public card to remix
    const pubCard = await client.request<{ card: { id: string } }>('POST', '/api/cards', {
      token: professor.token,
      body: { quote: 'Professor public note', visibility: 'public' },
    });
    assert.equal(pubCard.status, 201);

    // Before remixing, fan's request button status is locked
    const beforeStatus = await client.request<{
      canRequest: boolean;
      remixCount: number;
      remixThreshold: number;
      requireRecommendation: boolean;
    }>('GET', '/api/close-friends/status/professor', { token: fan.token });
    assert.equal(beforeStatus.status, 200);
    assert.equal(beforeStatus.data.canRequest, false);
    assert.equal(beforeStatus.data.remixCount, 0);
    assert.equal(beforeStatus.data.remixThreshold, 1);
    assert.equal(beforeStatus.data.requireRecommendation, false);

    // Remix once -> button immediately unlocks without needing recommendation
    const remix = await client.request('POST', '/api/cards', {
      token: fan.token,
      body: { quote: 'Fan remix', remixedFrom: pubCard.data.card.id },
    });
    assert.equal(remix.status, 201);

    const afterStatus = await client.request<{
      canRequest: boolean;
      remixCount: number;
    }>('GET', '/api/close-friends/status/professor', { token: fan.token });
    assert.equal(afterStatus.status, 200);
    assert.equal(afterStatus.data.canRequest, true);
    assert.equal(afterStatus.data.remixCount, 1);

    const reqRes = await client.request('POST', '/api/creators/professor/close-friend-requests', {
      token: fan.token,
    });
    assert.equal(reqRes.status, 201);

    // Direct add by @username blocks self and adds rayben immediately
    const selfAdd = await client.request('POST', '/api/close-friends/add', {
      token: professor.token,
      body: { username: '@professor' },
    });
    assert.equal(selfAdd.status, 400);

    const addRes = await client.request<{ friend: { username: string } }>(
      'POST',
      '/api/close-friends/add',
      {
        token: professor.token,
        body: { username: '@rayben' },
      }
    );
    assert.equal(addRes.status, 201);
    assert.equal(addRes.data.friend.username, 'rayben');

    const dupAdd = await client.request('POST', '/api/close-friends/add', {
      token: professor.token,
      body: { username: 'rayben' },
    });
    assert.equal(dupAdd.status, 409);

    // Public profile lists close friends when public
    const publicProfile = await client.request<{
      creator: {
        closeFriendsPublic: boolean;
        closeFriendsCount: number;
        closeFriends: Array<{ username: string }>;
      };
    }>('GET', '/api/creators/professor');
    assert.equal(publicProfile.status, 200);
    assert.equal(publicProfile.data.creator.closeFriendsPublic, true);
    assert.equal(publicProfile.data.creator.closeFriendsCount, 1);
    assert.deepEqual(
      publicProfile.data.creator.closeFriends.map((f) => f.username),
      ['rayben']
    );

    // Turning off showFriendsPublicly hides the friend list while keeping count accurate
    await client.request('PATCH', '/api/close-friends/settings', {
      token: professor.token,
      body: { showFriendsPublicly: false },
    });
    const privateRosterProfile = await client.request<{
      creator: {
        closeFriendsPublic: boolean;
        closeFriendsCount: number;
        closeFriends: Array<{ username: string }>;
      };
    }>('GET', '/api/creators/professor');
    assert.equal(privateRosterProfile.status, 200);
    assert.equal(privateRosterProfile.data.creator.closeFriendsPublic, false);
    assert.equal(privateRosterProfile.data.creator.closeFriendsCount, 1);
    assert.equal(privateRosterProfile.data.creator.closeFriends.length, 0);

    // Safety reporting: blocks self-report, bad reason, missing target, and duplicates
    const badReason = await client.request('POST', '/api/reports', {
      token: fan.token,
      body: { targetType: 'user', targetId: 'professor', reason: 'not-a-reason', details: '' },
    });
    assert.equal(badReason.status, 400);

    const selfReport = await client.request('POST', '/api/reports', {
      token: professor.token,
      body: { targetType: 'user', targetId: 'professor', reason: 'spam', details: '' },
    });
    assert.equal(selfReport.status, 400);

    const missingTarget = await client.request('POST', '/api/reports', {
      token: fan.token,
      body: { targetType: 'user', targetId: 'ghost_user', reason: 'spam', details: '' },
    });
    assert.equal(missingTarget.status, 404);

    const reportRes = await client.request<{ id: string; status: string }>(
      'POST',
      '/api/reports',
      {
        token: fan.token,
        body: {
          targetType: 'user',
          targetId: '@professor',
          reason: 'impersonation',
          details: 'Testing safety report workflow',
        },
      }
    );
    assert.equal(reportRes.status, 201);
    assert.equal(reportRes.data.status, 'open');

    const dupReport = await client.request('POST', '/api/reports', {
      token: fan.token,
      body: {
        targetType: 'user',
        targetId: 'professor',
        reason: 'impersonation',
        details: 'Duplicate report',
      },
    });
    assert.equal(dupReport.status, 429);

    // Non-owner cannot list or update reports
    const unauthReports = await client.request('GET', '/api/owner/reports', {
      token: fan.token,
    });
    assert.equal(unauthReports.status, 403);

    const unauthPatch = await client.request(
      'PATCH',
      `/api/owner/reports/${reportRes.data.id}`,
      { token: fan.token, body: { status: 'resolved' } }
    );
    assert.equal(unauthPatch.status, 403);

    // Report is stored and forwarded to ownerMessages
    const rawStore = JSON.parse(await fs.readFile(client.storePath, 'utf8')) as StoreData;
    assert.ok(rawStore.reports?.some((r) => r.id === reportRes.data.id));
    assert.ok(
      rawStore.ownerMessages.some(
        (m) => m.category === 'Report' && m.title.includes('@professor')
      )
    );
    assert.ok(rayben.user.username === 'rayben');
  } finally {
    await cleanup();
  }
});

test('15 unique reports auto-suspend account with appeal flow and admin ban/suspend controls', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'owneradmin',
      fullName: 'Owner Admin',
      email: 'oladoyeheritage445@gmail.com',
    });
    const target = await signupUser(client, {
      username: 'spammer',
      fullName: 'Target User',
      email: 'spammer@example.com',
    });

    // Submit 14 unique signed-in reports — user should remain active
    for (let i = 1; i <= 14; i += 1) {
      const reporter = await signupUser(client, {
        username: `reporter${i}`,
        fullName: `Reporter ${i}`,
        email: `reporter${i}@example.com`,
      });
      const rpt = await client.request<{
        id: string;
        autoSuspended: boolean;
        reportCount: number;
      }>('POST', '/api/reports', {
        token: reporter.token,
        body: {
          targetType: 'user',
          targetId: target.user.username,
          reason: 'spam',
          details: `Report number ${i}`,
        },
      });
      assert.equal(rpt.status, 201);
      assert.equal(rpt.data.autoSuspended, false);
      assert.equal(rpt.data.reportCount, i);
    }

    const meAt14 = await client.request<{ user: { accountStatus: string } }>(
      'GET',
      '/api/auth/me',
      { token: target.token }
    );
    assert.equal(meAt14.status, 200);
    assert.equal(meAt14.data.user.accountStatus, 'active');

    // 15th unique reporter triggers automatic suspension
    const reporter15 = await signupUser(client, {
      username: 'reporter15',
      fullName: 'Reporter 15',
      email: 'reporter15@example.com',
    });
    const rpt15 = await client.request<{
      id: string;
      autoSuspended: boolean;
      reportCount: number;
    }>('POST', '/api/reports', {
      token: reporter15.token,
      body: {
        targetType: 'user',
        targetId: target.user.username,
        reason: 'harassment',
        details: 'Threshold report 15',
      },
    });
    assert.equal(rpt15.status, 201);
    assert.equal(rpt15.data.autoSuspended, true);
    assert.equal(rpt15.data.reportCount, 15);

    // Public profile reflects suspended state and hides content
    const suspendedProfile = await client.request<{
      creator: { accountStatus: string; closeFriends: unknown[] };
      cards: unknown[];
    }>('GET', `/api/creators/${target.user.username}`);
    assert.equal(suspendedProfile.status, 200);
    assert.equal(suspendedProfile.data.creator.accountStatus, 'suspended');
    assert.equal(suspendedProfile.data.cards.length, 0);

    // Suspended user is blocked from reporting and normal protected endpoints
    const blockedReport = await client.request('POST', '/api/reports', {
      token: target.token,
      body: { targetType: 'user', targetId: 'reporter1', reason: 'spam', details: 'retaliation' },
    });
    assert.equal(blockedReport.status, 403);

    const blockedCards = await client.request('GET', '/api/cards', {
      token: target.token,
    });
    assert.equal(blockedCards.status, 403);

    // Suspended user can still check /api/auth/me and submit an appeal
    const meSuspended = await client.request<{
      user: { accountStatus: string; autoSuspended: boolean };
    }>('GET', '/api/auth/me', { token: target.token });
    assert.equal(meSuspended.status, 200);
    assert.equal(meSuspended.data.user.accountStatus, 'suspended');
    assert.equal(meSuspended.data.user.autoSuspended, true);

    const appealRes = await client.request<{ appeal: { id: string; status: string } }>(
      'POST',
      '/api/appeals',
      {
        token: target.token,
        body: { message: 'These reports were coordinated unfairly. Please review my account.' },
      }
    );
    assert.equal(appealRes.status, 201);
    assert.equal(appealRes.data.appeal.status, 'pending');

    const dupAppeal = await client.request('POST', '/api/appeals', {
      token: target.token,
      body: { message: 'Submitting another duplicate appeal message.' },
    });
    assert.equal(dupAppeal.status, 409);

    // Admin dashboard receives enriched reports and pending appeal
    const adminReports = await client.request<{
      reports: Array<{ targetUsername?: string; targetActiveReportCount?: number }>;
      autoSuspendThreshold: number;
    }>('GET', '/api/owner/reports', { token: owner.token });
    assert.equal(adminReports.status, 200);
    assert.equal(adminReports.data.autoSuspendThreshold, 15);
    assert.equal(adminReports.data.reports[0]?.targetActiveReportCount, 15);

    const adminAppeals = await client.request<{
      appeals: Array<{ id: string; status: string }>;
    }>('GET', '/api/owner/appeals', { token: owner.token });
    assert.equal(adminAppeals.status, 200);
    assert.equal(adminAppeals.data.appeals[0]?.id, appealRes.data.appeal.id);

    // Owner cannot suspend/ban own admin account
    const selfBan = await client.request(
      'PATCH',
      `/api/owner/users/${owner.user.id}/moderation`,
      { token: owner.token, body: { action: 'ban', reason: 'oops' } }
    );
    assert.equal(selfBan.status, 400);

    // Admin approves appeal -> reinstates account and resets active report counter
    const approveRes = await client.request<{ appeal: { status: string } }>(
      'PATCH',
      `/api/owner/appeals/${appealRes.data.appeal.id}`,
      { token: owner.token, body: { decision: 'approved', adminNote: 'Reviewed and cleared.' } }
    );
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.appeal.status, 'approved');

    const meReinstated = await client.request<{ user: { accountStatus: string } }>(
      'GET',
      '/api/auth/me',
      { token: target.token }
    );
    assert.equal(meReinstated.data.user.accountStatus, 'active');

    // Admin manually bans and then reviews rejected appeal
    const banRes = await client.request<{ user: { accountStatus: string } }>(
      'PATCH',
      `/api/owner/users/${target.user.id}/moderation`,
      { token: owner.token, body: { action: 'ban', reason: 'Severe violation' } }
    );
    assert.equal(banRes.status, 200);
    assert.equal(banRes.data.user.accountStatus, 'banned');

    const blockedWhileBanned = await client.request('GET', '/api/cards', {
      token: target.token,
    });
    assert.equal(blockedWhileBanned.status, 403);

    const rejectAppealRes = await client.request<{ appeal: { id: string } }>(
      'POST',
      '/api/appeals',
      {
        token: target.token,
        body: { message: 'Requesting reconsideration after the ban decision.' },
      }
    );
    assert.equal(rejectAppealRes.status, 201);

    const rejectDecision = await client.request<{ appeal: { status: string } }>(
      'PATCH',
      `/api/owner/appeals/${rejectAppealRes.data.appeal.id}`,
      { token: owner.token, body: { decision: 'rejected', adminNote: 'Violation confirmed.' } }
    );
    assert.equal(rejectDecision.status, 200);
    assert.equal(rejectDecision.data.appeal.status, 'rejected');

    const stillBanned = await client.request<{ user: { accountStatus: string } }>(
      'GET',
      '/api/auth/me',
      { token: target.token }
    );
    assert.equal(stillBanned.data.user.accountStatus, 'banned');
  } finally {
    await cleanup();
  }
});

test('delegated admin role management, person report wording, and cover focus position', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'primary_owner',
      fullName: 'Primary Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const alice = await signupUser(client, {
      username: 'alice_mod',
      fullName: 'Alice Moderator',
      email: 'alice@example.com',
    });
    const bob = await signupUser(client, {
      username: 'bob_user',
      fullName: 'Bob User',
      email: 'bob@example.com',
    });

    // Cover focus position persists and is exposed on public profile
    const coverPatch = await client.request<{ user: { coverPhotoPosition: string } }>(
      'PATCH',
      '/api/account',
      { token: alice.token, body: { coverPhotoPosition: 'top' } }
    );
    assert.equal(coverPatch.status, 200);
    assert.equal(coverPatch.data.user.coverPhotoPosition, 'top');

    const profileRes = await client.request<{
      creator: { coverPhotoPosition: string };
    }>('GET', `/api/creators/${alice.user.username}`);
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.data.creator.coverPhotoPosition, 'top');

    // Duplicate user report says "person", not "item"
    const firstReport = await client.request('POST', '/api/reports', {
      token: alice.token,
      body: { targetType: 'user', targetId: bob.user.username, reason: 'spam' },
    });
    assert.equal(firstReport.status, 201);
    const dupReport = await client.request<{ error: string }>('POST', '/api/reports', {
      token: alice.token,
      body: { targetType: 'user', targetId: bob.user.username, reason: 'spam' },
    });
    assert.equal(dupReport.status, 429);
    assert.match(dupReport.data.error, /for this person in the last 24 hours/i);

    // Non-admin cannot promote or access admin routes
    const deniedList = await client.request('GET', '/api/owner/users', { token: alice.token });
    assert.equal(deniedList.status, 403);
    const deniedPromote = await client.request(
      'PATCH',
      `/api/owner/users/${bob.user.id}/role`,
      { token: alice.token, body: { isAdmin: true } }
    );
    assert.equal(deniedPromote.status, 403);

    // Non-admin cannot delete or adjust reports
    const firstReportData = firstReport.data as { id: string };
    const deniedDelete = await client.request(
      'DELETE',
      `/api/owner/reports/${firstReportData.id}`,
      { token: alice.token }
    );
    assert.equal(deniedDelete.status, 403);
    const deniedAdjust = await client.request(
      'POST',
      `/api/owner/users/${bob.user.id}/reports/adjust`,
      { token: alice.token, body: { action: 'add', count: 3 } }
    );
    assert.equal(deniedAdjust.status, 403);

    // Owner promotes Alice by @username
    const promoteRes = await client.request<{
      user: { isOwner: boolean; isPrimaryOwner: boolean; isAdmin: boolean };
    }>('PATCH', `/api/owner/users/@${alice.user.username}/role`, {
      token: owner.token,
      body: { isAdmin: true },
    });
    assert.equal(promoteRes.status, 200);
    assert.equal(promoteRes.data.user.isOwner, true);
    assert.equal(promoteRes.data.user.isPrimaryOwner, false);
    assert.equal(promoteRes.data.user.isAdmin, true);

    // Delegated admin can access /api/owner/users
    const aliceUsers = await client.request<{
      users: Array<{ username: string; isPrimaryOwner: boolean; isAdmin: boolean }>;
    }>('GET', '/api/owner/users', { token: alice.token });
    assert.equal(aliceUsers.status, 200);
    assert.equal(
      aliceUsers.data.users.find((u) => u.username === owner.user.username)?.isPrimaryOwner,
      true
    );

    // Admin removes single report (repeat returns 404)
    const delOne = await client.request<{ ok: boolean; removedId: string }>(
      'DELETE',
      `/api/owner/reports/${firstReportData.id}`,
      { token: alice.token }
    );
    assert.equal(delOne.status, 200);
    assert.equal(delOne.data.removedId, firstReportData.id);
    const delAgain = await client.request(
      'DELETE',
      `/api/owner/reports/${firstReportData.id}`,
      { token: alice.token }
    );
    assert.equal(delAgain.status, 404);

    // Admin cannot add reports to primary owner or self
    const addOwner = await client.request(
      'POST',
      `/api/owner/users/${owner.user.id}/reports/adjust`,
      { token: alice.token, body: { action: 'add', count: 2 } }
    );
    assert.equal(addOwner.status, 400);
    const addSelf = await client.request(
      'POST',
      `/api/owner/users/${alice.user.id}/reports/adjust`,
      { token: alice.token, body: { action: 'add', count: 2 } }
    );
    assert.equal(addSelf.status, 400);

    // Admin adds 5, then 10 (hits 15 -> auto-suspends Bob), removes 4 -> 11, clears all -> 0
    const addFive = await client.request<{ openReportCount: number; autoSuspended: boolean }>(
      'POST',
      `/api/owner/users/${bob.user.id}/reports/adjust`,
      { token: alice.token, body: { action: 'add', count: 5, reason: 'spam' } }
    );
    assert.equal(addFive.status, 200);
    assert.equal(addFive.data.openReportCount, 5);
    assert.equal(addFive.data.autoSuspended, false);

    const addTen = await client.request<{ openReportCount: number; autoSuspended: boolean }>(
      'POST',
      `/api/owner/users/${bob.user.id}/reports/adjust`,
      { token: alice.token, body: { action: 'add', count: 10, reason: 'spam' } }
    );
    assert.equal(addTen.status, 200);
    assert.equal(addTen.data.openReportCount, 15);
    assert.equal(addTen.data.autoSuspended, true);

    const removeFour = await client.request<{ openReportCount: number; removedCount: number }>(
      'POST',
      `/api/owner/users/${bob.user.id}/reports/adjust`,
      { token: alice.token, body: { action: 'remove', count: 4 } }
    );
    assert.equal(removeFour.status, 200);
    assert.equal(removeFour.data.removedCount, 4);
    assert.equal(removeFour.data.openReportCount, 11);

    // Bulk delete 2 reports via /api/owner/reports/bulk-delete
    const listBeforeBulk = await client.request<{ reports: Array<{ id: string }> }>(
      'GET',
      '/api/owner/reports',
      { token: alice.token }
    );
    const twoIds = listBeforeBulk.data.reports.slice(0, 2).map((r) => r.id);
    const bulkDel = await client.request<{ removedCount: number }>(
      'POST',
      '/api/owner/reports/bulk-delete',
      { token: alice.token, body: { reportIds: twoIds } }
    );
    assert.equal(bulkDel.status, 200);
    assert.equal(bulkDel.data.removedCount, 2);

    // Clear all remaining reports for Bob
    const clearAll = await client.request<{ openReportCount: number }>(
      'POST',
      `/api/owner/users/${bob.user.id}/reports/adjust`,
      { token: alice.token, body: { action: 'clear' } }
    );
    assert.equal(clearAll.status, 200);
    assert.equal(clearAll.data.openReportCount, 0);

    // Delegated admin also auto-suspends at 15/15 and loses admin access until reinstated
    const suspendAlice = await client.request<{ openReportCount: number; autoSuspended: boolean }>(
      'POST',
      `/api/owner/users/${alice.user.id}/reports/adjust`,
      { token: owner.token, body: { action: 'add', count: 15, reason: 'spam' } }
    );
    assert.equal(suspendAlice.status, 200);
    assert.equal(suspendAlice.data.openReportCount, 15);
    assert.equal(suspendAlice.data.autoSuspended, true);

    const aliceBlocked = await client.request('GET', '/api/owner/users', { token: alice.token });
    assert.equal(aliceBlocked.status, 403);

    const reinstateAlice = await client.request('PATCH', `/api/owner/users/${alice.user.id}/moderation`, {
      token: owner.token,
      body: { action: 'reinstate', resetReports: true },
    });
    assert.equal(reinstateAlice.status, 200);

    // Delegated admin cannot modify roles at all (Owner-only -> 403)
    const demoteOwner = await client.request(
      'PATCH',
      `/api/owner/users/${owner.user.id}/role`,
      { token: alice.token, body: { isAdmin: false } }
    );
    assert.equal(demoteOwner.status, 403);

    const demoteSelf = await client.request(
      'PATCH',
      `/api/owner/users/${alice.user.id}/role`,
      { token: alice.token, body: { isAdmin: false } }
    );
    assert.equal(demoteSelf.status, 403);

    // Owner removes Alice's admin access -> immediately revoked
    const revokeRes = await client.request<{ user: { isOwner: boolean; isAdmin: boolean } }>(
      'PATCH',
      `/api/owner/users/${alice.user.id}/role`,
      { token: owner.token, body: { isAdmin: false } }
    );
    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.data.user.isOwner, false);
    assert.equal(revokeRes.data.user.isAdmin, false);

    const deniedAgain = await client.request('GET', '/api/owner/users', { token: alice.token });
    assert.equal(deniedAgain.status, 403);
  } finally {
    await cleanup();
  }
});

test('saving cards supports near-4MB PNG uploads, remixed image layers, and blocks unauthorized layers', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const alice = await signupUser(client, {
      username: 'alice_save',
      fullName: 'Alice Save',
      email: 'alice-save@example.com',
    });
    const bob = await signupUser(client, {
      username: 'bob_save',
      fullName: 'Bob Save',
      email: 'bob-save@example.com',
    });

    // 1. Upload a 3.9 MB PNG payload (>5MB base64 JSON) -> must succeed instead of 413
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const bigPng = Buffer.concat([pngMagic, Buffer.alloc(3_900_000, 0x41)]);
    const bigUpload = await client.request<{ imageKey: string; imageUrl: string }>(
      'POST',
      '/api/media/upload',
      {
        token: alice.token,
        body: { pngBase64: `data:image/png;base64,${bigPng.toString('base64')}` },
      }
    );
    assert.equal(bigUpload.status, 201);
    assert.ok(bigUpload.data.imageKey);

    // 2. Upload an image layer asset for Alice and save a public card
    const tinyPng = Buffer.concat([pngMagic, Buffer.alloc(64, 0x42)]);
    const assetUpload = await client.request<{ assetKey: string; assetUrl: string }>(
      'POST',
      '/api/media/upload-asset',
      {
        token: alice.token,
        body: { imageBase64: `data:image/png;base64,${tinyPng.toString('base64')}` },
      }
    );
    assert.equal(assetUpload.status, 201);

    const sampleLayer = {
      id: 'layer_1',
      name: 'Photo Layer',
      imageUrl: assetUpload.data.assetUrl,
      assetKey: assetUpload.data.assetKey,
      x: 50,
      y: 50,
      width: 40,
      height: 40,
      fit: 'cover',
      rotation: 0,
      opacity: 1,
      effects: {
        blur: 0,
        brightness: 100,
        contrast: 100,
        saturation: 100,
        grayscale: 0,
        overlayOpacity: 0,
      },
    };

    const aliceCard = await client.request<{ card: { id: string } }>('POST', '/api/cards', {
      token: alice.token,
      body: {
        quote: 'Original layered milestone',
        author: '@alice_save',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        visibility: 'public',
        imageKey: bigUpload.data.imageKey,
        imageUrl: bigUpload.data.imageUrl,
        imageMedia: { imageLayers: [sampleLayer] },
      },
    });
    assert.equal(aliceCard.status, 201);

    // 3. Unauthorized arbitrary foreign layer without valid remix still rejected with 400
    const blockedUnowned = await client.request('POST', '/api/cards', {
      token: bob.token,
      body: {
        quote: 'Injected layer test',
        author: '@bob_save',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        imageMedia: { imageLayers: [sampleLayer] },
      },
    });
    assert.equal(blockedUnowned.status, 400);

    // 4. Saving a genuine remix of Alice's public card preserves the layer and updates cleanly
    const bobRemix = await client.request<{ card: { id: string; imageMedia?: { imageLayers?: unknown[] } } }>(
      'POST',
      '/api/cards',
      {
        token: bob.token,
        body: {
          quote: 'Remixed layered milestone',
          author: '@bob_save',
          theme: 'midnight-dark',
          font: 'sans',
          aspectRatio: '1:1',
          remixedFrom: aliceCard.data.card.id,
          imageMedia: { imageLayers: [sampleLayer] },
        },
      }
    );
    assert.equal(bobRemix.status, 201);
    assert.equal(bobRemix.data.card.imageMedia?.imageLayers?.length, 1);

    const bobUpdate = await client.request<{ card: { quote: string; imageMedia?: { imageLayers?: unknown[] } } }>(
      'PUT',
      `/api/cards/${bobRemix.data.card.id}`,
      {
        token: bob.token,
        body: {
          quote: 'Updated remixed milestone',
          author: '@bob_save',
          theme: 'midnight-dark',
          font: 'sans',
          aspectRatio: '1:1',
          imageMedia: { imageLayers: [sampleLayer] },
        },
      }
    );
    assert.equal(bobUpdate.status, 200);
    assert.equal(bobUpdate.data.card.quote, 'Updated remixed milestone');
    assert.equal(bobUpdate.data.card.imageMedia?.imageLayers?.length, 1);
  } finally {
    await cleanup();
  }
});



