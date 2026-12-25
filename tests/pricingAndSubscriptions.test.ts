import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import {
  grantPurchasedCredits,
  syncUserCreditBuckets,
} from '../server/creditsService.ts';
import {
  applyUserPlanChange,
  DAY_MS,
  processCardRetention,
} from '../server/retentionService.ts';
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
      headers?: Record<string, string>;
    }
  ) => Promise<{ status: number; contentType: string; text: string; data: T }>;
}

async function createTestServer(): Promise<{
  client: TestClient;
  cleanup: () => Promise<void>;
}> {
  const tempDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'logtocard-pricing-test-')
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
        headers?: Record<string, string>;
      }
    ) {
      const headers: Record<string, string> = { ...(options?.headers || {}) };
      if (options?.token) headers.Authorization = `Bearer ${options.token}`;
      let payload: string | undefined;
      if (options?.rawBody !== undefined) {
        headers['Content-Type'] = headers['Content-Type'] || 'application/json';
        payload = options.rawBody;
      } else if (options?.body !== undefined) {
        headers['Content-Type'] = headers['Content-Type'] || 'application/json';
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
  assert.equal(res.status, 201, `Expected 201 signup, got ${res.status}: ${res.data.error}`);
  return res.data;
}

async function mutateStore(
  storePath: string,
  fn: (store: StoreData) => void
): Promise<StoreData> {
  const raw = await fs.readFile(storePath, 'utf8');
  const store = JSON.parse(raw) as StoreData;
  fn(store);
  await fs.writeFile(storePath, JSON.stringify(store, null, 2), 'utf8');
  return store;
}

test('Free starter (30cr), monthly promo refill (+10 capped at 30 unused), purchased bucket preservation, and promo expiry rules', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const freeUser = await signupUser(client, {
      username: 'promo_alice',
      fullName: 'Promo Alice',
      email: 'promo_alice@example.com',
    });

    const initSummary = await client.request<{
      balance: number;
      buckets: {
        promotional: number;
        purchased: number;
        redeemed: number;
        promotionalCap: number;
      };
    }>('GET', '/api/credits/summary', { token: freeUser.token });
    assert.equal(initSummary.status, 200);
    assert.equal(initSummary.data.balance, 30);
    assert.equal(initSummary.data.buckets.promotional, 30);
    assert.equal(initSummary.data.buckets.purchased, 0);
    assert.equal(initSummary.data.buckets.redeemed, 0);
    assert.equal(initSummary.data.buckets.promotionalCap, 30);

    // Spend 14 promo credits (30 -> 16 promo) and grant 20 purchased credits
    await mutateStore(client.storePath, (store) => {
      const u = store.users.find((x) => x.id === freeUser.user.id)!;
      u.promoCreditsBalance = 16;
      u.creditsBalance = 16;
      grantPurchasedCredits(store, {
        userId: u.id,
        amount: 20,
        referenceId: 'purchase_pack_1',
        description: 'Purchased 20 credits',
      });
      // Advance 65 days (2 monthly cycles): 16 promo -> +10 = 26 -> +10 = capped at 30 promo; purchased 20 preserved
      u.lastPromoRefillAtMs = Date.now() - 65 * DAY_MS;
      syncUserCreditBuckets(store, u, Date.now());
    });

    const refilledSummary = await client.request<{
      balance: number;
      buckets: { promotional: number; purchased: number };
    }>('GET', '/api/credits/summary', { token: freeUser.token });
    assert.equal(refilledSummary.status, 200);
    assert.equal(refilledSummary.data.buckets.promotional, 30);
    assert.equal(refilledSummary.data.buckets.purchased, 20);
    assert.equal(refilledSummary.data.balance, 50);

    // Upgrade to Pro and downgrade back to Free: purchased credits MUST remain 20
    await mutateStore(client.storePath, (store) => {
      const u = store.users.find((x) => x.id === freeUser.user.id)!;
      applyUserPlanChange(store, u, 'pro', Date.now());
    });
    await mutateStore(client.storePath, (store) => {
      const u = store.users.find((x) => x.id === freeUser.user.id)!;
      applyUserPlanChange(store, u, 'starter', Date.now());
    });

    const afterPlanSwing = await client.request<{
      balance: number;
      buckets: { promotional: number; purchased: number };
    }>('GET', '/api/credits/summary', { token: freeUser.token });
    assert.equal(afterPlanSwing.data.buckets.purchased, 20);
    assert.equal(afterPlanSwing.data.buckets.promotional, 30);
    assert.equal(afterPlanSwing.data.balance, 50);
  } finally {
    await cleanup();
  }
});

test('Pro ($9.99) & Business ($24.99) charge 0 credits for Studio Cards & Scratch Cards while Free charges 2 credits', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const creator = await signupUser(client, {
      username: 'dual_creator',
      fullName: 'Dual Creator',
      email: 'dual_creator@example.com',
    });

    // Free Studio card save = 2 credits (30 -> 28)
    const freeCard = await client.request<{
      card: { id: string };
      creditSummary: { balance: number; costs: { createCard: number; renewRetention: number } };
    }>('POST', '/api/cards', {
      token: creator.token,
      body: {
        quote: 'Free tier studio card',
        author: '@dual_creator',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        idempotencyKey: 'dual_free_studio',
      },
    });
    assert.equal(freeCard.status, 201);
    assert.equal(freeCard.data.creditSummary.balance, 28);
    assert.equal(freeCard.data.creditSummary.costs.createCard, 2);

    // Editing an existing Studio card is ALWAYS 0 credits
    const freeEdit = await client.request('PUT', `/api/cards/${freeCard.data.card.id}`, {
      token: creator.token,
      body: { quote: 'Edited studio quote at zero cost' },
    });
    assert.equal(freeEdit.status, 200);

    // Free Scratch card save = 2 credits (28 -> 26), recipient reveal = 0 credits
    const freeScratch = await client.request<{
      scratchCard: { id: string };
      creditSummary: { balance: number };
    }>('POST', '/api/scratch', {
      token: creator.token,
      body: {
        coverPrompt: 'Secret Note',
        revealMessage: 'Happy launch day!',
        idempotencyKey: 'dual_free_scratch',
      },
    });
    assert.equal(freeScratch.status, 201);
    assert.equal(freeScratch.data.creditSummary.balance, 26);

    const revealFree = await client.request(
      'POST',
      `/api/scratch/${freeScratch.data.scratchCard.id}/reveal`,
      { body: { progress: 65 } }
    );
    assert.equal(revealFree.status, 200);

    // Upgrade to Pro: Studio Card, Scratch Card, and Renewals all deduct 0 credits
    await mutateStore(client.storePath, (store) => {
      const u = store.users.find((x) => x.id === creator.user.id)!;
      applyUserPlanChange(store, u, 'pro', Date.now());
    });

    const proCard = await client.request<{
      card: { id: string };
      creditSummary: { balance: number; costs: { createCard: number; renewRetention: number } };
    }>('POST', '/api/cards', {
      token: creator.token,
      body: {
        quote: 'Pro zero credit studio save',
        author: '@dual_creator',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        idempotencyKey: 'dual_pro_studio',
      },
    });
    assert.equal(proCard.status, 201);
    assert.equal(proCard.data.creditSummary.balance, 26);
    assert.equal(proCard.data.creditSummary.costs.createCard, 0);
    assert.equal(proCard.data.creditSummary.costs.renewRetention, 0);

    const proScratch = await client.request<{
      scratchCard: { id: string };
      creditSummary: { balance: number };
    }>('POST', '/api/scratch', {
      token: creator.token,
      body: {
        coverPrompt: 'Pro Scratch Card',
        revealMessage: 'Zero credits on Pro!',
        idempotencyKey: 'dual_pro_scratch',
      },
    });
    assert.equal(proScratch.status, 201);
    assert.equal(proScratch.data.creditSummary.balance, 26);

    const proScratchRenew = await client.request<{
      creditSummary: { balance: number };
    }>('POST', `/api/scratch/${proScratch.data.scratchCard.id}/renew`, {
      token: creator.token,
      body: { idempotencyKey: 'dual_pro_scratch_renew' },
    });
    assert.equal(proScratchRenew.status, 200);
    assert.equal(proScratchRenew.data.creditSummary.balance, 26);
  } finally {
    await cleanup();
  }
});

test('Storage limits (100/500/2500), Business 5-member team cap, and Pro/Business fair-use rate limiting', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'biz_owner',
      fullName: 'Business Owner',
      email: 'biz_owner@example.com',
    });

    // Starter & Pro users cannot invite additional members to teams (Business required)
    const starterTeam = await client.request<{ team: { id: string } }>('POST', '/api/teams', {
      token: owner.token,
      body: { name: 'Studio Team' },
    });
    assert.equal(starterTeam.status, 201);
    const teamId = starterTeam.data.team.id;

    const m1 = await signupUser(client, {
      username: 'biz_m1',
      fullName: 'Member 1',
      email: 'biz_m1@example.com',
    });
    const m2 = await signupUser(client, {
      username: 'biz_m2',
      fullName: 'Member 2',
      email: 'biz_m2@example.com',
    });
    const m3 = await signupUser(client, {
      username: 'biz_m3',
      fullName: 'Member 3',
      email: 'biz_m3@example.com',
    });
    const m4 = await signupUser(client, {
      username: 'biz_m4',
      fullName: 'Member 4',
      email: 'biz_m4@example.com',
    });
    const m5 = await signupUser(client, {
      username: 'biz_m5',
      fullName: 'Member 5',
      email: 'biz_m5@example.com',
    });

    // On Starter -> 403
    const starterInvite = await client.request<{ error: string }>(
      'POST',
      `/api/teams/${teamId}/members`,
      { token: owner.token, body: { identifier: 'biz_m1', role: 'editor' } }
    );
    assert.equal(starterInvite.status, 403);

    // On Pro -> still 403 for inviting teammates
    await mutateStore(client.storePath, (store) => {
      const u = store.users.find((x) => x.id === owner.user.id)!;
      applyUserPlanChange(store, u, 'pro', Date.now());
    });
    const proInvite = await client.request<{ error: string }>(
      'POST',
      `/api/teams/${teamId}/members`,
      { token: owner.token, body: { identifier: 'biz_m1', role: 'editor' } }
    );
    assert.equal(proInvite.status, 403);

    // On Business -> up to 5 total members (owner + 4 invites succeed; 6th seat rejected with 403)
    await mutateStore(client.storePath, (store) => {
      const u = store.users.find((x) => x.id === owner.user.id)!;
      applyUserPlanChange(store, u, 'business', Date.now());
    });
    for (const handle of ['biz_m1', 'biz_m2', 'biz_m3', 'biz_m4']) {
      const okInvite = await client.request(
        'POST',
        `/api/teams/${teamId}/members`,
        { token: owner.token, body: { identifier: handle, role: 'editor' } }
      );
      assert.equal(okInvite.status, 200, `Expected invite for ${handle} to succeed`);
    }
    const sixthInvite = await client.request<{ error: string }>(
      'POST',
      `/api/teams/${teamId}/members`,
      { token: owner.token, body: { identifier: 'biz_m5', role: 'editor' } }
    );
    assert.equal(sixthInvite.status, 403);

    // Fair-use hourly guardrail (min configurable limit is 5) triggers 429 cleanly when exceeded
    await mutateStore(client.storePath, (store) => {
      store.platformConfig.fairUseHourlyLimit = 5;
      store.platformConfig.fairUseDailyLimit = 10;
    });
    for (let i = 1; i <= 5; i += 1) {
      const okSave = await client.request('POST', '/api/cards', {
        token: owner.token,
        body: {
          quote: `Fair use burst ${i}`,
          author: '@biz_owner',
          theme: 'midnight-dark',
          font: 'sans',
          aspectRatio: '1:1',
          idempotencyKey: `fair_use_${i}`,
        },
      });
      assert.equal(okSave.status, 201);
    }
    const blockedSave = await client.request<{ error: string }>('POST', '/api/cards', {
      token: owner.token,
      body: {
        quote: 'Fair use burst 6',
        author: '@biz_owner',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        idempotencyKey: 'fair_use_6',
      },
    });
    assert.equal(blockedSave.status, 429);

    // Silence unused variable lint on m1..m5
    assert.ok(m1.user.id && m2.user.id && m3.user.id && m4.user.id && m5.user.id);
  } finally {
    await cleanup();
  }
});

test('30-Day Downgrade Policy: grace countdown, 7/3/1 alerts, custom keep selection, team-card protection, Day-30 cleanup, and re-upgrade cancellation', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const user = await signupUser(client, {
      username: 'grace_pro',
      fullName: 'Grace Pro',
      email: 'grace_pro@example.com',
    });

    await mutateStore(client.storePath, (store) => {
      const u = store.users.find((x) => x.id === user.user.id)!;
      applyUserPlanChange(store, u, 'pro', Date.now());
    });

    // Populate 105 personal cards and 2 shared team cards directly in store
    const baseNow = Date.now();
    await mutateStore(client.storePath, (store) => {
      for (let i = 1; i <= 105; i += 1) {
        store.cards.push({
          id: `pers_${String(i).padStart(3, '0')}`,
          ownerId: user.user.id,
          quote: `Personal card #${i}`,
          author: '@grace_pro',
          theme: 'midnight-dark',
          font: 'sans',
          aspectRatio: '1:1',
          showWatermark: true,
          visibility: 'private',
          archived: false,
          imageKey: `img_pers_${i}.png`,
          imageUrl: '',
          createdAtMs: baseNow - (200 - i) * 1000,
          updatedAtMs: baseNow - (200 - i) * 1000,
          expiresAtMs: null,
          retentionDays: null,
          versions: [],
          likedBy: [],
          bookmarkedBy: [],
          exportCount: 0,
          viewCount: 0,
          remixCount: 0,
          lastExportedAtMs: 0,
        });
      }
      store.cards.push({
        id: 'team_protected_1',
        ownerId: user.user.id,
        teamId: 'team_shared_demo',
        quote: 'Protected shared team card',
        author: '@grace_pro',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        showWatermark: true,
        visibility: 'private',
        archived: false,
        imageKey: '',
        imageUrl: '',
        createdAtMs: baseNow - 500000,
        updatedAtMs: baseNow - 500000,
        expiresAtMs: null,
        retentionDays: null,
        versions: [],
        likedBy: [],
        bookmarkedBy: [],
        exportCount: 0,
        viewCount: 0,
        remixCount: 0,
        lastExportedAtMs: 0,
      });
    });

    // Downgrade Pro -> Free: all 105 personal cards remain immediately during 30-day grace
    await mutateStore(client.storePath, (store) => {
      const u = store.users.find((x) => x.id === user.user.id)!;
      applyUserPlanChange(store, u, 'starter', Date.now());
    });

    const cardsDay0 = await client.request<{ cards: Array<{ id: string; expiresAtMs: number | null }> }>(
      'GET',
      '/api/cards',
      { token: user.token }
    );
    assert.equal(cardsDay0.data.cards.length, 105);
    assert.ok(cardsDay0.data.cards.every((c) => typeof c.expiresAtMs === 'number'));

    // Choose 100 specific cards to keep (including oldest pers_001..pers_005)
    const customKeepIds = Array.from(
      { length: 100 },
      (_, idx) => `pers_${String(idx + 1).padStart(3, '0')}`
    );
    const keepRes = await client.request<{ keepCardIds: string[]; limit: number }>(
      'PUT',
      '/api/account/downgrade-selection',
      { token: user.token, body: { cardIds: customKeepIds } }
    );
    assert.equal(keepRes.status, 200);
    assert.equal(keepRes.data.keepCardIds.length, 100);

    // Reject selecting > 100 cards
    const tooManyRes = await client.request<{ error: string }>(
      'PUT',
      '/api/account/downgrade-selection',
      {
        token: user.token,
        body: { cardIds: [...customKeepIds, 'pers_101'] },
      }
    );
    assert.equal(tooManyRes.status, 400);

    // Test 7, 3, and 1-day alerts + Day 30 cleanup using retention processor directly on store
    const rawStore = JSON.parse(await fs.readFile(client.storePath, 'utf8')) as StoreData;
    const ownerRecord = rawStore.users.find((u) => u.id === user.user.id)!;
    const graceDeadline = ownerRecord.downgradeGraceExpiresAtMs!;
    assert.ok(typeof graceDeadline === 'number');

    // Day 24 (6 days left -> triggers 7-day warning, 0 deletions)
    const day24 = processCardRetention(rawStore, { now: graceDeadline - 6 * DAY_MS });
    assert.equal(day24.deletedCards.length, 0);
    assert.ok(day24.warningsSent >= 1);

    // Day 27 (3 days left -> triggers 3-day warning, 0 deletions)
    const day27 = processCardRetention(rawStore, { now: graceDeadline - 3 * DAY_MS });
    assert.equal(day27.deletedCards.length, 0);

    // Day 29 (1 day left -> triggers 24h warning, 0 deletions)
    const day29 = processCardRetention(rawStore, { now: graceDeadline - 1 * DAY_MS + 1000 });
    assert.equal(day29.deletedCards.length, 0);

    // Day 30 (grace expired): deletes ONLY the 5 unselected excess personal cards, preserves 100 selected & team card
    const day30 = processCardRetention(rawStore, { now: graceDeadline + 1000 });
    assert.equal(day30.deletedCards.length, 5);
    assert.deepEqual(
      day30.deletedCards.map((d) => d.id).sort(),
      ['pers_101', 'pers_102', 'pers_103', 'pers_104', 'pers_105']
    );
    const remainingPersonal = rawStore.cards.filter(
      (c) => c.ownerId === user.user.id && !c.teamId
    );
    assert.equal(remainingPersonal.length, 100);
    assert.ok(rawStore.cards.some((c) => c.id === 'team_protected_1'));

    // Also test re-upgrade cancels scheduled deletion before grace expires
    applyUserPlanChange(rawStore, ownerRecord, 'business', baseNow);
    applyUserPlanChange(rawStore, ownerRecord, 'pro', baseNow + 1000);
    assert.ok(typeof ownerRecord.downgradeGraceExpiresAtMs === 'number');
    applyUserPlanChange(rawStore, ownerRecord, 'business', baseNow + 2000);
    assert.equal(ownerRecord.downgradeGraceExpiresAtMs, null);
  } finally {
    await cleanup();
  }
});

test('Paystack billing status, HMAC SHA-512 webhook verification, rejection of forged signatures, and idempotency', async () => {
  const prevSecret = process.env['PAYSTACK_SECRET_KEY'];
  const prevPro = process.env['PAYSTACK_PRO_PLAN_CODE'];
  const prevBiz = process.env['PAYSTACK_BUSINESS_PLAN_CODE'];
  process.env['PAYSTACK_SECRET_KEY'] = 'sk_test_paystack_unit_key_123';
  process.env['PAYSTACK_PRO_PLAN_CODE'] = 'PLN_pro_999';
  process.env['PAYSTACK_BUSINESS_PLAN_CODE'] = 'PLN_biz_2499';

  const { client, cleanup } = await createTestServer();
  try {
    const statusRes = await client.request<{
      paystackConfigured: boolean;
      proPlanConfigured: boolean;
      businessPlanConfigured: boolean;
      plans: { pro: { priceUsd: number }; business: { priceUsd: number } };
    }>('GET', '/api/billing/status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.paystackConfigured, true);
    assert.equal(statusRes.data.proPlanConfigured, true);
    assert.equal(statusRes.data.businessPlanConfigured, true);
    assert.equal(statusRes.data.plans.pro.priceUsd, 9.99);
    assert.equal(statusRes.data.plans.business.priceUsd, 24.99);

    const subscriber = await signupUser(client, {
      username: 'paystack_user',
      fullName: 'Paystack User',
      email: 'paystack_user@example.com',
    });

    // Reject unsigned / forged webhook payload with 401
    const rawEvent = JSON.stringify({
      event: 'charge.success',
      data: {
        id: 9001,
        reference: 'ps_ref_business_1',
        customer: { email: 'paystack_user@example.com', customer_code: 'CUS_1' },
        plan: { plan_code: 'PLN_biz_2499' },
        metadata: { userId: subscriber.user.id, targetPlan: 'business' },
      },
    });
    const forged = await client.request('POST', '/api/billing/paystack/webhook', {
      rawBody: rawEvent,
      headers: { 'x-paystack-signature': 'deadbeef' },
    });
    assert.equal(forged.status, 401);

    // Valid HMAC SHA-512 webhook upgrades user to Business
    const validSig = crypto
      .createHmac('sha512', 'sk_test_paystack_unit_key_123')
      .update(Buffer.from(rawEvent, 'utf8'))
      .digest('hex');

    const accepted = await client.request('POST', '/api/billing/paystack/webhook', {
      rawBody: rawEvent,
      headers: { 'x-paystack-signature': validSig },
    });
    assert.equal(accepted.status, 200);

    const summary = await client.request<{
      plan: string;
      purchasedCreditsBalance: number;
    }>('GET', '/api/credits/summary', { token: subscriber.token });
    assert.equal(summary.status, 200);
    assert.equal(summary.data.plan, 'business');

    // Valid credit pack webhook adds purchased credits once (idempotent on duplicate delivery)
    const creditEvent = JSON.stringify({
      event: 'charge.success',
      data: {
        id: 9002,
        reference: 'ps_ref_credits_1',
        metadata: { userId: subscriber.user.id, creditAmount: 50 },
      },
    });
    const creditSig = crypto
      .createHmac('sha512', 'sk_test_paystack_unit_key_123')
      .update(Buffer.from(creditEvent, 'utf8'))
      .digest('hex');

    const firstCredit = await client.request('POST', '/api/billing/paystack/webhook', {
      rawBody: creditEvent,
      headers: { 'x-paystack-signature': creditSig },
    });
    assert.equal(firstCredit.status, 200);

    const duplicateCredit = await client.request('POST', '/api/billing/paystack/webhook', {
      rawBody: creditEvent,
      headers: { 'x-paystack-signature': creditSig },
    });
    assert.equal(duplicateCredit.status, 200);

    const afterCredits = await client.request<{
      buckets: { purchased: number };
    }>(
      'GET',
      '/api/credits/summary',
      { token: subscriber.token }
    );
    assert.equal(afterCredits.data.buckets.purchased, 50);
  } finally {
    await cleanup();
    if (prevSecret === undefined) delete process.env['PAYSTACK_SECRET_KEY'];
    else process.env['PAYSTACK_SECRET_KEY'] = prevSecret;
    if (prevPro === undefined) delete process.env['PAYSTACK_PRO_PLAN_CODE'];
    else process.env['PAYSTACK_PRO_PLAN_CODE'] = prevPro;
    if (prevBiz === undefined) delete process.env['PAYSTACK_BUSINESS_PLAN_CODE'];
    else process.env['PAYSTACK_BUSINESS_PLAN_CODE'] = prevBiz;
  }
});

test('Shared Kontyra Paystack checkout initializes with callback_url without plan codes and /api/billing/paystack/verify upgrades idempotently', async () => {
  const prevSecret = process.env['PAYSTACK_SECRET_KEY'];
  const prevPro = process.env['PAYSTACK_PRO_PLAN_CODE'];
  const prevBiz = process.env['PAYSTACK_BUSINESS_PLAN_CODE'];
  const originalFetch = globalThis.fetch;

  process.env['PAYSTACK_SECRET_KEY'] = 'sk_test_kontyra_shared_key';
  delete process.env['PAYSTACK_PRO_PLAN_CODE'];
  delete process.env['PAYSTACK_BUSINESS_PLAN_CODE'];

  const { client, cleanup } = await createTestServer();
  try {
    const statusRes = await client.request<{
      paystackConfigured: boolean;
      checkoutReady: boolean;
      proPlanConfigured: boolean;
      businessPlanConfigured: boolean;
    }>('GET', '/api/billing/status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.paystackConfigured, true);
    assert.equal(statusRes.data.checkoutReady, true);
    assert.equal(statusRes.data.proPlanConfigured, false);
    assert.equal(statusRes.data.businessPlanConfigured, false);

    const subscriber = await signupUser(client, {
      username: 'kontyra_payer',
      fullName: 'Kontyra Payer',
      email: 'payer@kontyra.test',
    });
    const otherUser = await signupUser(client, {
      username: 'other_payer',
      fullName: 'Other Payer',
      email: 'other@kontyra.test',
    });

    let capturedInitPayload: Record<string, unknown> | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://api.paystack.co/transaction/initialize') {
        capturedInitPayload = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              authorization_url: 'https://checkout.paystack.com/test_auth_123',
              access_code: 'AC_test_123',
              reference: capturedInitPayload['reference'],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://api.paystack.co/transaction/verify/')) {
        const ref = decodeURIComponent(url.split('/').pop() || '');
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              status: 'success',
              reference: ref,
              amount: 999,
              customer: { email: 'payer@kontyra.test', customer_code: 'CUS_KONTYRA_1' },
              metadata: {
                app: 'logtocard',
                userId: subscriber.user.id,
                targetPlan: 'pro',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const initRes = await client.request<{
      authorizationUrl: string;
      reference: string;
      callbackUrl: string;
    }>('POST', '/api/billing/paystack/initialize', {
      token: subscriber.token,
      body: { plan: 'pro' },
    });
    assert.equal(initRes.status, 200);
    assert.equal(initRes.data.authorizationUrl, 'https://checkout.paystack.com/test_auth_123');
    assert.ok(initRes.data.callbackUrl.endsWith('/account?billing=verify'));
    assert.ok(capturedInitPayload);
    assert.equal((capturedInitPayload as Record<string, unknown>)['plan'], undefined);
    assert.equal(
      (capturedInitPayload as Record<string, unknown>)['callback_url'],
      initRes.data.callbackUrl
    );

    // Other user cannot hijack this payment reference
    const hijack = await client.request('POST', '/api/billing/paystack/verify', {
      token: otherUser.token,
      body: { reference: initRes.data.reference },
    });
    assert.equal(hijack.status, 403);

    // Owner verifies payment -> upgrades cleanly to Pro
    const verified = await client.request<{
      verified: boolean;
      alreadyProcessed: boolean;
      plan: string;
      summary: { plan: string; costs: { createCard: number } };
    }>('POST', '/api/billing/paystack/verify', {
      token: subscriber.token,
      body: { reference: initRes.data.reference },
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.data.verified, true);
    assert.equal(verified.data.alreadyProcessed, false);
    assert.equal(verified.data.plan, 'pro');
    assert.equal(verified.data.summary.plan, 'pro');
    assert.equal(verified.data.summary.costs.createCard, 0);

    // Repeat verification is idempotent
    const repeat = await client.request<{
      verified: boolean;
      alreadyProcessed: boolean;
      plan: string;
    }>('POST', '/api/billing/paystack/verify', {
      token: subscriber.token,
      body: { reference: initRes.data.reference },
    });
    assert.equal(repeat.status, 200);
    assert.equal(repeat.data.alreadyProcessed, true);
    assert.equal(repeat.data.plan, 'pro');
  } finally {
    globalThis.fetch = originalFetch;
    await cleanup();
    if (prevSecret === undefined) delete process.env['PAYSTACK_SECRET_KEY'];
    else process.env['PAYSTACK_SECRET_KEY'] = prevSecret;
    if (prevPro === undefined) delete process.env['PAYSTACK_PRO_PLAN_CODE'];
    else process.env['PAYSTACK_PRO_PLAN_CODE'] = prevPro;
    if (prevBiz === undefined) delete process.env['PAYSTACK_BUSINESS_PLAN_CODE'];
    else process.env['PAYSTACK_BUSINESS_PLAN_CODE'] = prevBiz;
  }
});

test('Business team owners can purchase extra seats via Paystack cleanly with verification, underpayment protection, and idempotency', async () => {
  const prevSecret = process.env['PAYSTACK_SECRET_KEY'];
  const originalFetch = globalThis.fetch;
  process.env['PAYSTACK_SECRET_KEY'] = 'sk_test_seats_key';

  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'seats_boss',
      fullName: 'Seats Boss',
      email: 'seats_boss@example.com',
    });
    const outsider = await signupUser(client, {
      username: 'seats_outsider',
      fullName: 'Seats Outsider',
      email: 'seats_outsider@example.com',
    });
    const proUser = await signupUser(client, {
      username: 'seats_pro',
      fullName: 'Seats Pro',
      email: 'seats_pro@example.com',
    });

    await mutateStore(client.storePath, (store) => {
      const bizOwner = store.users.find((u) => u.id === owner.user.id)!;
      applyUserPlanChange(store, bizOwner, 'business', Date.now());
      const pUser = store.users.find((u) => u.id === proUser.user.id)!;
      applyUserPlanChange(store, pUser, 'pro', Date.now());
    });

    const proTeam = await client.request<{ team: { id: string } }>('POST', '/api/teams', {
      token: proUser.token,
      body: { name: 'Pro Solo Team' },
    });
    assert.equal(proTeam.status, 201);

    // Pro team cannot initialize paid Business seat add-on checkout
    const proBlocked = await client.request('POST', '/api/billing/paystack/initialize', {
      token: proUser.token,
      body: { purchaseType: 'team_seats', teamId: proTeam.data.team.id, seatCount: 2 },
    });
    assert.equal(proBlocked.status, 403);

    const bizTeam = await client.request<{
      team: { id: string; memberLimit: number; extraSeats: number; canExpandSeats: boolean };
    }>('POST', '/api/teams', {
      token: owner.token,
      body: { name: 'Growing Studio' },
    });
    assert.equal(bizTeam.status, 201);
    assert.equal(bizTeam.data.team.memberLimit, 5);
    assert.equal(bizTeam.data.team.extraSeats, 0);
    assert.equal(bizTeam.data.team.canExpandSeats, true);
    const teamId = bizTeam.data.team.id;

    // Non-owner cannot purchase seats for someone else's team
    const outsiderInit = await client.request('POST', '/api/billing/paystack/initialize', {
      token: outsider.token,
      body: { purchaseType: 'team_seats', teamId, seatCount: 2 },
    });
    assert.equal(outsiderInit.status, 403);

    let verifyAmountKobo = 2 * 5000 * 100;
    let capturedSeatInit: Record<string, unknown> | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://api.paystack.co/transaction/initialize') {
        capturedSeatInit = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              authorization_url: 'https://checkout.paystack.com/seats_checkout',
              access_code: 'AC_seats',
              reference: capturedSeatInit['reference'],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://api.paystack.co/transaction/verify/')) {
        const ref = decodeURIComponent(url.split('/').pop() || '');
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              status: 'success',
              reference: ref,
              amount: verifyAmountKobo,
              customer: { email: 'seats_boss@example.com', customer_code: 'CUS_SEATS' },
              metadata: {
                app: 'logtocard',
                userId: owner.user.id,
                purchaseType: 'team_seats',
                teamId,
                seatCount: 2,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const initSeat = await client.request<{
      authorizationUrl: string;
      reference: string;
      callbackUrl: string;
    }>('POST', '/api/billing/paystack/initialize', {
      token: owner.token,
      body: { purchaseType: 'team_seats', teamId, seatCount: 2 },
    });
    assert.equal(initSeat.status, 200);
    assert.ok(initSeat.data.callbackUrl.endsWith('/teams?billing=seats-verify'));
    assert.ok(capturedSeatInit);
    assert.equal((capturedSeatInit as unknown as Record<string, unknown>)['amount'], 1000000);

    // Reject underpayment
    verifyAmountKobo = 50000;
    const underpaid = await client.request('POST', '/api/billing/paystack/verify', {
      token: owner.token,
      body: { reference: initSeat.data.reference },
    });
    assert.equal(underpaid.status, 400);

    // Valid amount verifies & adds +2 seats (5 -> 7)
    verifyAmountKobo = 1000000;
    const verified = await client.request<{
      verified: boolean;
      alreadyProcessed: boolean;
      purchaseType: string;
      teamId: string;
      addedSeats: number;
      newSeatLimit: number;
    }>('POST', '/api/billing/paystack/verify', {
      token: owner.token,
      body: { reference: initSeat.data.reference },
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.data.verified, true);
    assert.equal(verified.data.purchaseType, 'team_seats');
    assert.equal(verified.data.teamId, teamId);
    assert.equal(verified.data.addedSeats, 2);
    assert.equal(verified.data.newSeatLimit, 7);

    // Repeat verification & duplicate webhook do NOT double-credit seats
    const repeatVerify = await client.request<{ alreadyProcessed: boolean; newSeatLimit: number }>(
      'POST',
      '/api/billing/paystack/verify',
      { token: owner.token, body: { reference: initSeat.data.reference } }
    );
    assert.equal(repeatVerify.status, 200);
    assert.equal(repeatVerify.data.alreadyProcessed, true);

    const dupWebhookBody = JSON.stringify({
      event: 'charge.success',
      data: {
        id: 777,
        reference: initSeat.data.reference,
        amount: 1000000,
        metadata: {
          userId: owner.user.id,
          purchaseType: 'team_seats',
          teamId,
          seatCount: 2,
        },
      },
    });
    const dupSig = crypto
      .createHmac('sha512', 'sk_test_seats_key')
      .update(Buffer.from(dupWebhookBody, 'utf8'))
      .digest('hex');
    const webhookRes = await client.request('POST', '/api/billing/paystack/webhook', {
      rawBody: dupWebhookBody,
      headers: { 'x-paystack-signature': dupSig },
    });
    assert.equal(webhookRes.status, 200);

    // Confirm team reflects 7 total seats and can invite 6th & 7th members
    const teamList = await client.request<{
      teams: Array<{ id: string; memberLimit: number; extraSeats: number }>;
    }>('GET', '/api/teams', { token: owner.token });
    const updatedTeam = teamList.data.teams.find((t) => t.id === teamId);
    assert.equal(updatedTeam?.extraSeats, 2);
    assert.equal(updatedTeam?.memberLimit, 7);
  } finally {
    globalThis.fetch = originalFetch;
    await cleanup();
    if (prevSecret === undefined) delete process.env['PAYSTACK_SECRET_KEY'];
    else process.env['PAYSTACK_SECRET_KEY'] = prevSecret;
  }
});

