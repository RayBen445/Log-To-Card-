import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import { applyUserPlanChange } from '../server/retentionService.ts';
import type { StoreData } from '../server/storeTypes.ts';

interface TestClient {
  storePath: string;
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
    storePath,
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

test('custom verifiedSinceLabel (330BC), Team profile, Business-plan verification, and delete choices', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'owneruser',
      fullName: 'Primary Owner',
      email: 'oladoyeheritage445@gmail.com',
    });

    // Set playful verifiedSinceLabel on owner without touching verified status.
    const labelRes = await client.request<{
      user: { isVerified: boolean; verifiedSinceLabel?: string };
    }>('PATCH', `/api/owner/users/${owner.user.id}/verification`, {
      token: owner.token,
      body: { isVerified: true, verifiedSinceLabel: '330BC' },
    });
    assert.equal(labelRes.status, 200);
    assert.equal(labelRes.data.user.verifiedSinceLabel, '330BC');

    const ownerProfile = await client.request<{
      creator: { isVerified: boolean; verifiedSinceLabel?: string };
    }>('GET', '/api/creators/owneruser');
    assert.equal(ownerProfile.status, 200);
    assert.equal(ownerProfile.data.creator.verifiedSinceLabel, '330BC');

    // Create a free creator and a team they own.
    const freeCreator = await signupUser(client, {
      username: 'freelead',
      fullName: 'Free Lead',
      email: 'freelead@example.com',
    });
    const teamMoveRes = await client.request<{
      team: { id: string; slug: string; ownerPlan: string; isVerified: boolean };
    }>('POST', '/api/teams', {
      token: freeCreator.token,
      body: { name: 'Alpha Move Studio', bio: 'Cards moved on delete.' },
    });
    assert.equal(teamMoveRes.status, 201);
    const teamMoveId = teamMoveRes.data.team.id;
    const teamMoveSlug = teamMoveRes.data.team.slug;

    // Non-business team cannot be verified.
    const blockedVerify = await client.request<{ error: string }>(
      'PATCH',
      `/api/owner/teams/${teamMoveId}/verification`,
      { token: owner.token, body: { isVerified: true, verifiedSinceLabel: '330BC' } }
    );
    assert.equal(blockedVerify.status, 400);

    // Upgrade owner to business directly in test store so owner's team can be verified.
    const rawStore = await fs.readFile(client.storePath, 'utf8');
    const store = JSON.parse(rawStore) as StoreData;
    const targetUser = store.users.find((u) => u.id === freeCreator.user.id);
    assert.ok(targetUser);
    applyUserPlanChange(store, targetUser, 'business');
    await fs.writeFile(client.storePath, JSON.stringify(store, null, 2), 'utf8');

    // Now Business-plan team can be verified with a custom label.
    const teamVerify = await client.request<{
      team: { isVerified: boolean; verifiedSinceLabel?: string; ownerPlan: string };
    }>('PATCH', `/api/owner/teams/${teamMoveId}/verification`, {
      token: owner.token,
      body: { isVerified: true, verifiedSinceLabel: 'Since 330BC' },
    });
    assert.equal(teamVerify.status, 200);
    assert.equal(teamVerify.data.team.isVerified, true);
    assert.equal(teamVerify.data.team.verifiedSinceLabel, 'Since 330BC');

    // Update team profile details.
    const patchTeam = await client.request<{
      team: { slug: string; bio: string; isPublic: boolean };
    }>('PATCH', `/api/teams/${teamMoveId}`, {
      token: freeCreator.token,
      body: { slug: 'alpha-hq', bio: 'Updated team bio', isPublic: true },
    });
    assert.equal(patchTeam.status, 200);
    assert.equal(patchTeam.data.team.slug, 'alpha-hq');

    // Add a public card inside the team.
    const cardKeep = await client.request<{ card: { id: string; teamId?: string } }>(
      'POST',
      '/api/cards',
      {
        token: freeCreator.token,
        body: {
          quote: 'Team card that should move home',
          author: '@freelead',
          theme: 'midnight-dark',
          font: 'sans',
          aspectRatio: '1:1',
          visibility: 'public',
          teamId: teamMoveId,
        },
      }
    );
    assert.equal(cardKeep.status, 201);

    // Public team profile exposes badge, label, and published card.
    const pubTeam = await client.request<{
      team: { slug: string; isVerified: boolean; verifiedSinceLabel?: string; publicCount: number };
      cards: Array<{ id: string }>;
    }>('GET', '/api/public-teams/alpha-hq');
    assert.equal(pubTeam.status, 200);
    assert.equal(pubTeam.data.team.isVerified, true);
    assert.equal(pubTeam.data.team.verifiedSinceLabel, 'Since 330BC');
    assert.equal(pubTeam.data.cards.some((c) => c.id === cardKeep.data.card.id), true);

    // Old slug returns 404.
    const oldSlug = await client.request('GET', `/api/public-teams/${teamMoveSlug}`);
    assert.equal(oldSlug.status, 404);

    // Delete team with cardAction: 'move' preserves the card in personal workspace.
    const delMove = await client.request<{ deleted: boolean; affectedCards: number; cardAction: string }>(
      'DELETE',
      `/api/teams/${teamMoveId}`,
      { token: freeCreator.token, body: { cardAction: 'move' } }
    );
    assert.equal(delMove.status, 200);
    assert.equal(delMove.data.cardAction, 'move');
    assert.equal(delMove.data.affectedCards, 1);

    const personalCardCheck = await client.request<{ card: { id: string; teamId?: string } }>(
      'GET',
      `/api/public-cards/${cardKeep.data.card.id}`
    );
    assert.equal(personalCardCheck.status, 200);
    assert.equal(personalCardCheck.data.card.teamId, undefined);

    // Create another team + card and delete with cardAction: 'delete'.
    const teamDelRes = await client.request<{ team: { id: string } }>('POST', '/api/teams', {
      token: freeCreator.token,
      body: { name: 'Temp Delete Team' },
    });
    assert.equal(teamDelRes.status, 201);
    const cardGone = await client.request<{ card: { id: string } }>('POST', '/api/cards', {
      token: freeCreator.token,
      body: {
        quote: 'Team card deleted permanently',
        author: '@freelead',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        visibility: 'public',
        teamId: teamDelRes.data.team.id,
      },
    });
    assert.equal(cardGone.status, 201);

    const delAll = await client.request<{ deleted: boolean; affectedCards: number; cardAction: string }>(
      'DELETE',
      `/api/teams/${teamDelRes.data.team.id}`,
      { token: freeCreator.token, body: { cardAction: 'delete' } }
    );
    assert.equal(delAll.status, 200);
    assert.equal(delAll.data.cardAction, 'delete');
    assert.equal(delAll.data.affectedCards, 1);

    const goneCheck = await client.request('GET', `/api/public-cards/${cardGone.data.card.id}`);
    assert.equal(goneCheck.status, 404);
  } finally {
    await cleanup();
  }
});

test('team name/handle availability verification, private/public teams, and join requests', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const teamOwner = await signupUser(client, {
      username: 'studiolead',
      fullName: 'Studio Lead',
      email: 'lead@example.com',
    });
    const applicant = await signupUser(client, {
      username: 'designerjoe',
      fullName: 'Designer Joe',
      email: 'joe@example.com',
    });

    // Upgrade team owner to business plan so approving a second member succeeds.
    const rawStore = await fs.readFile(client.storePath, 'utf8');
    const store = JSON.parse(rawStore) as StoreData;
    const ownerRecord = store.users.find((u) => u.id === teamOwner.user.id);
    assert.ok(ownerRecord);
    applyUserPlanChange(store, ownerRecord, 'business');
    await fs.writeFile(client.storePath, JSON.stringify(store, null, 2), 'utf8');

    // Reserved names/handles are rejected by availability check and create endpoint.
    const reservedCheck = await client.request<{
      available: boolean;
      error?: string;
    }>('GET', '/api/teams/check-availability?name=Admin');
    assert.equal(reservedCheck.status, 200);
    assert.equal(reservedCheck.data.available, false);

    const reservedLogoCheck = await client.request<{
      available: boolean;
    }>('GET', '/api/teams/check-availability?name=LogToCard');
    assert.equal(reservedLogoCheck.status, 200);
    assert.equal(reservedLogoCheck.data.available, false);

    const reservedCreate = await client.request<{ error: string }>('POST', '/api/teams', {
      token: teamOwner.token,
      body: { name: 'Valid Team Name', slug: 'admin' },
    });
    assert.equal(reservedCreate.status, 409);

    // Fresh team name is available.
    const freshCheck = await client.request<{
      available: boolean;
      normalizedSlug: string;
    }>('GET', '/api/teams/check-availability?name=Kontyra%20Collective');
    assert.equal(freshCheck.status, 200);
    assert.equal(freshCheck.data.available, true);
    assert.equal(freshCheck.data.normalizedSlug, 'kontyra-collective');

    // Create a public team with join requests enabled.
    const publicTeamRes = await client.request<{
      team: { id: string; slug: string; isPublic: boolean; allowJoinRequests: boolean };
    }>('POST', '/api/teams', {
      token: teamOwner.token,
      body: {
        name: 'Kontyra Collective',
        bio: 'Design & product studio team.',
        isPublic: true,
        allowJoinRequests: true,
      },
    });
    assert.equal(publicTeamRes.status, 201);
    const pubTeamId = publicTeamRes.data.team.id;
    const pubTeamSlug = publicTeamRes.data.team.slug;
    assert.equal(publicTeamRes.data.team.isPublic, true);
    assert.equal(publicTeamRes.data.team.allowJoinRequests, true);

    // Duplicate team name (case-insensitive) fails availability & returns 409.
    const dupCheck = await client.request<{ available: boolean }>(
      'GET',
      '/api/teams/check-availability?name=kontyra%20collective'
    );
    assert.equal(dupCheck.status, 200);
    assert.equal(dupCheck.data.available, false);

    const dupCreate = await client.request<{ error: string }>('POST', '/api/teams', {
      token: applicant.token,
      body: { name: 'kontyra collective' },
    });
    assert.equal(dupCreate.status, 409);

    // Private team is hidden from public team profile endpoint.
    const privateTeamRes = await client.request<{
      team: { id: string; slug: string; isPublic: boolean; allowJoinRequests: boolean };
    }>('POST', '/api/teams', {
      token: teamOwner.token,
      body: { name: 'Secret Vault Team', isPublic: false },
    });
    assert.equal(privateTeamRes.status, 201);
    assert.equal(privateTeamRes.data.team.isPublic, false);
    assert.equal(privateTeamRes.data.team.allowJoinRequests, false);

    const privateLookup = await client.request(
      'GET',
      `/api/public-teams/${privateTeamRes.data.team.slug}`
    );
    assert.equal(privateLookup.status, 404);

    // Applicant checks join status on public team -> not a member, no request.
    const statusBefore = await client.request<{
      isMember: boolean;
      requestStatus: string | null;
      allowJoinRequests: boolean;
    }>('GET', `/api/public-teams/${pubTeamSlug}/join-status`, { token: applicant.token });
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.data.isMember, false);
    assert.equal(statusBefore.data.requestStatus, null);
    assert.equal(statusBefore.data.allowJoinRequests, true);

    // Applicant sends join request.
    const reqRes = await client.request<{
      request: { id: string; status: string; username: string };
    }>('POST', `/api/public-teams/${pubTeamSlug}/join-requests`, {
      token: applicant.token,
      body: { message: 'Would love to collaborate on cards!' },
    });
    assert.equal(reqRes.status, 201);
    assert.equal(reqRes.data.request.status, 'pending');
    const requestId = reqRes.data.request.id;

    // Duplicate pending request is rejected.
    const dupReq = await client.request<{ error: string }>(
      'POST',
      `/api/public-teams/${pubTeamSlug}/join-requests`,
      { token: applicant.token, body: { message: 'Checking again' } }
    );
    assert.equal(dupReq.status, 409);

    // Join status now shows pending.
    const statusPending = await client.request<{
      isMember: boolean;
      requestStatus: string | null;
    }>('GET', `/api/public-teams/${pubTeamSlug}/join-status`, { token: applicant.token });
    assert.equal(statusPending.status, 200);
    assert.equal(statusPending.data.isMember, false);
    assert.equal(statusPending.data.requestStatus, 'pending');

    // Non-owner cannot list join requests.
    const listForbidden = await client.request(
      'GET',
      `/api/teams/${pubTeamId}/join-requests`,
      { token: applicant.token }
    );
    assert.equal(listForbidden.status, 403);

    // Owner sees pending request and approves applicant as editor.
    const listOwner = await client.request<{
      requests: Array<{ id: string; status: string; username: string }>;
    }>('GET', `/api/teams/${pubTeamId}/join-requests`, { token: teamOwner.token });
    assert.equal(listOwner.status, 200);
    assert.equal(listOwner.data.requests.length, 1);
    assert.equal(listOwner.data.requests[0].username, 'designerjoe');

    const approveRes = await client.request<{
      request: { status: string };
      team: { members: Array<{ userId: string; role: string }> };
    }>('PATCH', `/api/teams/${pubTeamId}/join-requests/${requestId}`, {
      token: teamOwner.token,
      body: { action: 'approve', role: 'editor' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.request.status, 'approved');
    const addedMember = approveRes.data.team.members.find(
      (m) => m.userId === applicant.user.id
    );
    assert.equal(addedMember?.role, 'editor');

    // Applicant join status now shows member & receives notification.
    const statusMember = await client.request<{
      isMember: boolean;
      role: string | null;
      requestStatus: string | null;
    }>('GET', `/api/public-teams/${pubTeamSlug}/join-status`, { token: applicant.token });
    assert.equal(statusMember.status, 200);
    assert.equal(statusMember.data.isMember, true);
    assert.equal(statusMember.data.role, 'editor');
    assert.equal(statusMember.data.requestStatus, 'approved');

    const applicantNotifs = await client.request<{
      notifications: Array<{ title: string }>;
    }>('GET', '/api/notifications', { token: applicant.token });
    assert.equal(applicantNotifs.status, 200);
    assert.ok(
      applicantNotifs.data.notifications.some((n) => /team|approved|joined/i.test(n.title))
    );

    // Disabling allowJoinRequests blocks new join requests with 403.
    const outsider = await signupUser(client, {
      username: 'outsiderdev',
      fullName: 'Outsider Dev',
      email: 'outsider@example.com',
    });
    const disableReq = await client.request('PATCH', `/api/teams/${pubTeamId}`, {
      token: teamOwner.token,
      body: { allowJoinRequests: false },
    });
    assert.equal(disableReq.status, 200);

    const blockedReq = await client.request<{ error: string }>(
      'POST',
      `/api/public-teams/${pubTeamSlug}/join-requests`,
      { token: outsider.token, body: { message: 'Please let me in' } }
    );
    assert.equal(blockedReq.status, 403);
  } finally {
    await cleanup();
  }
});

test('free accounts cannot create or switch to private teams, and public directory excludes private teams', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const freeUser = await signupUser(client, {
      username: 'freemaker',
      fullName: 'Free Maker',
      email: 'freemaker@example.com',
    });
    const proUser = await signupUser(client, {
      username: 'promaker',
      fullName: 'Pro Maker',
      email: 'promaker@example.com',
    });

    // Upgrade proUser to Pro plan
    const rawStore = await fs.readFile(client.storePath, 'utf8');
    const store = JSON.parse(rawStore) as StoreData;
    const proRecord = store.users.find((u) => u.id === proUser.user.id);
    assert.ok(proRecord);
    applyUserPlanChange(store, proRecord, 'pro');
    await fs.writeFile(client.storePath, JSON.stringify(store, null, 2), 'utf8');

    // Free account CANNOT create a private team (403)
    const freePrivateRes = await client.request<{ error: string }>('POST', '/api/teams', {
      token: freeUser.token,
      body: { name: 'Free Secret Vault', isPublic: false },
    });
    assert.equal(freePrivateRes.status, 403);

    // Free account CAN create a public team
    const freePublicRes = await client.request<{
      team: { id: string; slug: string; isPublic: boolean };
    }>('POST', '/api/teams', {
      token: freeUser.token,
      body: {
        name: 'Free Creators Guild',
        bio: 'Open community design guild',
        isPublic: true,
        allowJoinRequests: true,
      },
    });
    assert.equal(freePublicRes.status, 201);
    assert.equal(freePublicRes.data.team.isPublic, true);

    // Free account CANNOT switch their public team to private (403)
    const freeSwitchPrivate = await client.request<{ error: string }>(
      'PATCH',
      `/api/teams/${freePublicRes.data.team.id}`,
      {
        token: freeUser.token,
        body: { isPublic: false },
      }
    );
    assert.equal(freeSwitchPrivate.status, 403);

    // Pro account CAN create a private team
    const proPrivateRes = await client.request<{
      team: { id: string; slug: string; isPublic: boolean };
    }>('POST', '/api/teams', {
      token: proUser.token,
      body: {
        name: 'Pro Stealth Lab',
        bio: 'Members-only workspace',
        isPublic: false,
      },
    });
    assert.equal(proPrivateRes.status, 201);
    assert.equal(proPrivateRes.data.team.isPublic, false);
    const proPrivateTeamId = proPrivateRes.data.team.id;

    // Private team appears in proUser's /api/teams, NOT freeUser's /api/teams
    const proMyTeams = await client.request<{ teams: Array<{ id: string }> }>('GET', '/api/teams', {
      token: proUser.token,
    });
    assert.equal(proMyTeams.status, 200);
    assert.ok(proMyTeams.data.teams.some((t) => t.id === proPrivateTeamId));

    const freeMyTeams = await client.request<{ teams: Array<{ id: string }> }>(
      'GET',
      '/api/teams',
      { token: freeUser.token }
    );
    assert.equal(freeMyTeams.status, 200);
    assert.equal(
      freeMyTeams.data.teams.some((t) => t.id === proPrivateTeamId),
      false
    );

    // Card saved into a private team does not leak in /api/explore, /api/public-cards/:id, or /api/creators/:username
    const privateTeamCard = await client.request<{ card: { id: string } }>('POST', '/api/cards', {
      token: proUser.token,
      body: {
        quote: 'Internal stealth roadmap quote',
        author: '@promaker',
        visibility: 'public',
        teamId: proPrivateTeamId,
      },
    });
    assert.equal(privateTeamCard.status, 201);
    const privateCardId = privateTeamCard.data.card.id;

    const exploreRes = await client.request<{ cards: Array<{ id: string }> }>(
      'GET',
      '/api/explore'
    );
    assert.equal(exploreRes.status, 200);
    assert.equal(
      exploreRes.data.cards.some((c) => c.id === privateCardId),
      false
    );

    const cardLookupRes = await client.request('GET', `/api/public-cards/${privateCardId}`);
    assert.equal(cardLookupRes.status, 404);

    const creatorProfileRes = await client.request<{ cards: Array<{ id: string }> }>(
      'GET',
      '/api/creators/promaker'
    );
    assert.equal(creatorProfileRes.status, 200);
    assert.equal(
      creatorProfileRes.data.cards.some((c) => c.id === privateCardId),
      false
    );

    // Public directory (/api/public-teams) finds public teams, NEVER private teams
    const searchPrivate = await client.request<{
      teams: Array<{ id: string; slug: string }>;
      total: number;
    }>('GET', '/api/public-teams?q=Stealth');
    assert.equal(searchPrivate.status, 200);
    assert.equal(
      searchPrivate.data.teams.some((t) => t.id === proPrivateTeamId),
      false
    );

    const searchGuild = await client.request<{
      teams: Array<{
        id: string;
        slug: string;
        viewerIsMember?: boolean;
        viewerRequestStatus?: 'pending' | null;
      }>;
      total: number;
    }>('GET', '/api/public-teams?q=Guild&filter=open', { token: proUser.token });
    assert.equal(searchGuild.status, 200);
    const foundGuild = searchGuild.data.teams.find(
      (t) => t.id === freePublicRes.data.team.id
    );
    assert.ok(foundGuild);
    assert.equal(foundGuild.viewerIsMember, false);
    assert.equal(foundGuild.viewerRequestStatus, null);

    // After requesting to join, /api/public-teams reflects viewerRequestStatus: 'pending'
    const joinReq = await client.request(
      'POST',
      `/api/public-teams/${freePublicRes.data.team.slug}/join-requests`,
      { token: proUser.token, body: { message: 'Excited to join!' } }
    );
    assert.equal(joinReq.status, 201);

    const searchAfterJoinReq = await client.request<{
      teams: Array<{
        id: string;
        viewerIsMember?: boolean;
        viewerRequestStatus?: 'pending' | null;
      }>;
    }>('GET', '/api/public-teams?q=@free-creators-guild', { token: proUser.token });
    assert.equal(searchAfterJoinReq.status, 200);
    const foundAfter = searchAfterJoinReq.data.teams.find(
      (t) => t.id === freePublicRes.data.team.id
    );
    assert.ok(foundAfter);
    assert.equal(foundAfter.viewerRequestStatus, 'pending');
  } finally {
    await cleanup();
  }
});
