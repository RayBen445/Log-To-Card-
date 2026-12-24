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
    options?: { token?: string; body?: unknown }
  ) => Promise<{ status: number; data: T }>;
}

async function createTestServer(): Promise<{
  client: TestClient;
  cleanup: () => Promise<void>;
}> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-official-team-test-'));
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
  const res = await client.request<{ token: string; user: { id: string; username: string } }>(
    'POST',
    '/api/auth/signup',
    {
      body: {
        username: input.username,
        fullName: input.fullName,
        email: input.email,
        password: 'Password123',
        confirmPassword: 'Password123',
        acceptedLegalDocuments: true,
      },
    }
  );
  assert.equal(res.status, 201);
  return res.data;
}

test('official team is derived from the primary owner account and locked down', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'owneruser',
      fullName: 'Primary Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const outsider = await signupUser(client, {
      username: 'outsider',
      fullName: 'Outside Creator',
      email: 'outside@example.com',
    });
    const editor = await signupUser(client, {
      username: 'teameditor',
      fullName: 'Team Editor',
      email: 'editor@example.com',
    });

    // Primary owner's team is automatically the Official Team.
    const officialRes = await client.request<{
      team: {
        id: string;
        slug: string;
        isOfficial: boolean;
        allowJoinRequests: boolean;
        isVerified: boolean;
      };
    }>('POST', '/api/teams', {
      token: owner.token,
      body: { name: 'LogToCard Official', allowJoinRequests: true },
    });
    assert.equal(officialRes.status, 201);
    assert.equal(officialRes.data.team.isOfficial, true);
    assert.equal(officialRes.data.team.allowJoinRequests, false);
    assert.equal(officialRes.data.team.isVerified, false);
    const officialTeamId = officialRes.data.team.id;
    const officialSlug = officialRes.data.team.slug;

    // A regular account's team is not official.
    const regularRes = await client.request<{
      team: { id: string; slug: string; isOfficial: boolean; allowJoinRequests: boolean };
    }>('POST', '/api/teams', {
      token: outsider.token,
      body: { name: 'Outside Studio' },
    });
    assert.equal(regularRes.status, 201);
    assert.equal(regularRes.data.team.isOfficial, false);
    assert.equal(regularRes.data.team.allowJoinRequests, true);

    // Workspace listing reflects the official flag only for the owner's team.
    const ownerTeams = await client.request<{
      teams: Array<{ id: string; isOfficial: boolean }>;
    }>('GET', '/api/teams', { token: owner.token });
    assert.equal(ownerTeams.status, 200);
    assert.equal(ownerTeams.data.teams.find((t) => t.id === officialTeamId)?.isOfficial, true);

    const outsiderTeams = await client.request<{
      teams: Array<{ id: string; isOfficial: boolean }>;
    }>('GET', '/api/teams', { token: outsider.token });
    assert.equal(outsiderTeams.status, 200);
    assert.equal(outsiderTeams.data.teams.every((t) => t.isOfficial === false), true);

    // Public team profile exposes the official flag and disables join requests.
    const publicTeam = await client.request<{
      team: { isOfficial: boolean; allowJoinRequests: boolean; ownerUsername: string };
    }>('GET', `/api/public-teams/${officialSlug}`);
    assert.equal(publicTeam.status, 200);
    assert.equal(publicTeam.data.team.isOfficial, true);
    assert.equal(publicTeam.data.team.allowJoinRequests, false);
    assert.equal(publicTeam.data.team.ownerUsername, 'owneruser');

    // Official identity points to the @logtocard account, never the team owner.
    const identity = await client.request<{
      account: { username: string } | null;
      team: { name: string; slug: string } | null;
    }>('GET', '/api/official-identity');
    assert.equal(identity.status, 200);
    assert.equal(identity.data.account?.username, 'logtocard');
    assert.notEqual(identity.data.account?.username, 'owneruser');
    assert.equal(identity.data.team?.slug, officialSlug);

    // Official team rejects join requests.
    const joinReq = await client.request<{ error: string }>(
      'POST',
      `/api/public-teams/${officialSlug}/join-requests`,
      { token: outsider.token, body: { message: 'Let me in' } }
    );
    assert.equal(joinReq.status, 403);
    assert.match(joinReq.data.error, /official/i);

    // Owner cannot flip join requests back on.
    const patchJoin = await client.request<{
      team: { isOfficial: boolean; allowJoinRequests: boolean };
    }>('PATCH', `/api/teams/${officialTeamId}`, {
      token: owner.token,
      body: { allowJoinRequests: true, bio: 'Official updates from LogToCard.' },
    });
    assert.equal(patchJoin.status, 200);
    assert.equal(patchJoin.data.team.allowJoinRequests, false);
    assert.equal(patchJoin.data.team.isOfficial, true);

    // Official team management works without a Business plan on the owner account.
    const inviteRes = await client.request<{
      team: { members: Array<{ userId: string; role: string }> };
    }>('POST', `/api/teams/${officialTeamId}/members`, {
      token: owner.token,
      body: { identifier: 'teameditor', role: 'editor' },
    });
    assert.equal(inviteRes.status, 200);
    assert.equal(inviteRes.data.team.members.length, 2);
    assert.equal(
      inviteRes.data.team.members.some((m) => m.userId === editor.user.id),
      true
    );

    // Regular teams still require Business for invites.
    const blockedInvite = await client.request<{ error: string }>(
      'POST',
      `/api/teams/${regularRes.data.team.id}/members`,
      { token: outsider.token, body: { identifier: 'teameditor' } }
    );
    assert.equal(blockedInvite.status, 403);

    // The official team cannot be deleted.
    const deleteRes = await client.request<{ error: string }>(
      'DELETE',
      `/api/teams/${officialTeamId}`,
      { token: owner.token, body: { cardAction: 'move' } }
    );
    assert.equal(deleteRes.status, 403);
    assert.match(deleteRes.data.error, /official/i);

    // Owner admin listing shows the official flag.
    const adminTeams = await client.request<{
      teams: Array<{ id: string; isOfficial?: boolean }>;
    }>('GET', '/api/owner/teams', { token: owner.token });
    assert.equal(adminTeams.status, 200);
    assert.equal(adminTeams.data.teams.find((t) => t.id === officialTeamId)?.isOfficial, true);
  } finally {
    await cleanup();
  }
});

test('official identity prefers the @logtocard account and the Log To Card team over other official teams', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'heritageowner',
      fullName: 'Heritage Owner',
      email: 'oladoyeheritage445@gmail.com',
    });

    const kontyraRes = await client.request<{ team: { id: string; slug: string; isOfficial: boolean } }>(
      'POST',
      '/api/teams',
      { token: owner.token, body: { name: 'Kontyra Official' } }
    );
    assert.equal(kontyraRes.status, 201);
    assert.equal(kontyraRes.data.team.isOfficial, true);

    const logToCardRes = await client.request<{ team: { id: string; slug: string; isOfficial: boolean } }>(
      'POST',
      '/api/teams',
      { token: owner.token, body: { name: 'Log To Card' } }
    );
    assert.equal(logToCardRes.status, 201);
    assert.equal(logToCardRes.data.team.isOfficial, true);

    const identity = await client.request<{
      account: { username: string } | null;
      team: { name: string; slug: string } | null;
    }>('GET', '/api/official-identity');
    assert.equal(identity.status, 200);
    assert.equal(identity.data.account?.username, 'logtocard');
    assert.equal(identity.data.team?.slug, 'log-to-card');
    assert.equal(identity.data.team?.name, 'Log To Card');
  } finally {
    await cleanup();
  }
});

test('owner creates function-focused official teams under @logtocard and delegates management cleanly', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'heritageboss',
      fullName: 'Heritage Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const designer = await signupUser(client, {
      username: 'bgartist',
      fullName: 'Background Artist',
      email: 'artist@example.com',
    });
    const viewer = await signupUser(client, {
      username: 'readonlyuser',
      fullName: 'Read Only User',
      email: 'viewer@example.com',
    });

    // Create Official Changelogs team under @logtocard
    const changelogsRes = await client.request<{
      team: {
        id: string;
        slug: string;
        isOfficial: boolean;
        ownedByLogtocard: boolean;
        officialFunction: string;
      };
      workspaceTeam: {
        id: string;
        canManage: boolean;
        ownedByLogtocard: boolean;
      };
    }>('POST', '/api/owner/teams/official', {
      token: owner.token,
      body: {
        name: 'Log To Card Changelogs',
        officialFunction: 'changelogs',
        officialBadge: 'gold',
        assignToLogtocard: true,
      },
    });
    assert.equal(changelogsRes.status, 201);
    assert.equal(changelogsRes.data.team.isOfficial, true);
    assert.equal(changelogsRes.data.team.ownedByLogtocard, true);
    assert.equal(changelogsRes.data.team.officialFunction, 'changelogs');
    assert.equal(changelogsRes.data.workspaceTeam.canManage, true);

    // Create Official Background Designer team under @logtocard
    const bgTeamRes = await client.request<{
      team: {
        id: string;
        slug: string;
        isOfficial: boolean;
        ownedByLogtocard: boolean;
        officialFunction: string;
      };
    }>('POST', '/api/owner/teams/official', {
      token: owner.token,
      body: {
        name: 'Log To Card Background Designer',
        officialFunction: 'background_designer',
        officialBadge: 'gold',
        assignToLogtocard: true,
      },
    });
    assert.equal(bgTeamRes.status, 201);
    assert.equal(bgTeamRes.data.team.officialFunction, 'background_designer');
    const bgTeamId = bgTeamRes.data.team.id;

    // Primary owner sees both @logtocard teams in GET /api/teams with canManage and can edit bio
    const ownerTeams = await client.request<{
      teams: Array<{ id: string; ownedByLogtocard?: boolean; canManage?: boolean; officialFunction?: string }>;
    }>('GET', '/api/teams', { token: owner.token });
    assert.equal(ownerTeams.status, 200);
    const listedChangelogs = ownerTeams.data.teams.find((t) => t.id === changelogsRes.data.team.id);
    assert.equal(listedChangelogs?.ownedByLogtocard, true);
    assert.equal(listedChangelogs?.canManage, true);
    assert.equal(listedChangelogs?.officialFunction, 'changelogs');

    const editChangelogs = await client.request<{ team: { bio: string } }>(
      'PATCH',
      `/api/teams/${changelogsRes.data.team.id}`,
      { token: owner.token, body: { bio: 'Official release notes from @logtocard.' } }
    );
    assert.equal(editChangelogs.status, 200);
    assert.equal(editChangelogs.data.team.bio, 'Official release notes from @logtocard.');

    // Public team profile for Changelogs receives synced changelog release cards & exposes officialFunction
    const publicChangelogs = await client.request<{
      team: { officialFunction?: string; ownedByLogtocard?: boolean };
      cards: Array<{ id: string }>;
    }>('GET', `/api/public-teams/${changelogsRes.data.team.slug}`);
    assert.equal(publicChangelogs.status, 200);
    assert.equal(publicChangelogs.data.team.officialFunction, 'changelogs');
    assert.equal(publicChangelogs.data.team.ownedByLogtocard, true);
    assert.equal(
      publicChangelogs.data.cards.some((c) => c.id.startsWith('card_changelog_')),
      true
    );

    // Official identity returns teams array including both new official teams
    const identity = await client.request<{
      teams?: Array<{ slug: string; officialFunction?: string }>;
    }>('GET', '/api/official-identity');
    assert.equal(identity.status, 200);
    assert.equal(
      identity.data.teams?.some((t) => t.officialFunction === 'changelogs'),
      true
    );
    assert.equal(
      identity.data.teams?.some((t) => t.officialFunction === 'background_designer'),
      true
    );

    // Invite an editor and a viewer into Log To Card Background Designer
    const addEditor = await client.request('POST', `/api/teams/${bgTeamId}/members`, {
      token: owner.token,
      body: { identifier: 'bgartist', role: 'editor' },
    });
    assert.equal(addEditor.status, 200);

    const addViewer = await client.request('POST', `/api/teams/${bgTeamId}/members`, {
      token: owner.token,
      body: { identifier: 'readonlyuser', role: 'viewer' },
    });
    assert.equal(addViewer.status, 200);

    // Editor of Official Background Designer team passes background admin auth
    // (reaches R2 storage check -> 503 with disableR2: true rather than 401/403)
    const designerAdminCheck = await client.request('GET', '/api/backgrounds/admin', {
      token: designer.token,
    });
    assert.notEqual(designerAdminCheck.status, 401);
    assert.notEqual(designerAdminCheck.status, 403);
    assert.equal(designerAdminCheck.status, 503);

    // Viewer role is denied /api/backgrounds/admin
    const viewerAdminCheck = await client.request('GET', '/api/backgrounds/admin', {
      token: viewer.token,
    });
    assert.equal(viewerAdminCheck.status, 403);
  } finally {
    await cleanup();
  }
});

test('creator team affiliation enforces membership/eligibility and updates dynamically on removal', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'platformboss',
      fullName: 'Platform Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const member = await signupUser(client, {
      username: 'staffcreator',
      fullName: 'Staff Creator',
      email: 'staff@example.com',
    });
    const outsider = await signupUser(client, {
      username: 'randomcreator',
      fullName: 'Random Creator',
      email: 'random@example.com',
    });

    // Create Official team and Verified-less regular team
    const officialRes = await client.request<{ team: { id: string; slug: string } }>(
      'POST',
      '/api/owner/teams/official',
      {
        token: owner.token,
        body: { name: 'Log To Card', officialFunction: 'platform' },
      }
    );
    assert.equal(officialRes.status, 201);
    const officialTeamId = officialRes.data.team.id;

    const regularRes = await client.request<{ team: { id: string } }>('POST', '/api/teams', {
      token: outsider.token,
      body: { name: 'Unverified Crew' },
    });
    assert.equal(regularRes.status, 201);

    // Unverified team cannot be selected as affiliation
    const rejectUnverified = await client.request<{ error: string }>('PATCH', '/api/account', {
      token: outsider.token,
      body: { affiliatedTeamId: regularRes.data.team.id },
    });
    assert.equal(rejectUnverified.status, 400);

    // Non-member cannot affiliate with Official team
    const rejectOutsider = await client.request<{ error: string }>('PATCH', '/api/account', {
      token: outsider.token,
      body: { affiliatedTeamId: officialTeamId },
    });
    assert.equal(rejectOutsider.status, 403);

    // Add member to Official team, then allow them to set affiliation
    const inviteRes = await client.request('POST', `/api/teams/${officialTeamId}/members`, {
      token: owner.token,
      body: { identifier: 'staffcreator', role: 'editor' },
    });
    assert.equal(inviteRes.status, 200);

    const setAffiliate = await client.request<{
      user: {
        affiliatedTeamId: string | null;
        affiliation: { teamId: string; teamName: string; teamSlug: string; badgeVariant: string } | null;
      };
    }>('PATCH', '/api/account', {
      token: member.token,
      body: { affiliatedTeamId: officialTeamId },
    });
    assert.equal(setAffiliate.status, 200);
    assert.equal(setAffiliate.data.user.affiliatedTeamId, officialTeamId);
    assert.equal(setAffiliate.data.user.affiliation?.teamSlug, officialRes.data.team.slug);
    assert.equal(setAffiliate.data.user.affiliation?.badgeVariant, 'official');

    // Public creator profile exposes affiliation
    const publicCreatorBefore = await client.request<{
      creator: { affiliation?: { teamName: string; teamSlug: string } | null };
    }>('GET', '/api/creators/staffcreator');
    assert.equal(publicCreatorBefore.status, 200);
    assert.equal(publicCreatorBefore.data.creator.affiliation?.teamName, 'Log To Card');

    // Create a second Official team and invite staffcreator so they can affiliate with both
    const changelogTeamRes = await client.request<{ team: { id: string; slug: string } }>(
      'POST',
      '/api/owner/teams/official',
      {
        token: owner.token,
        body: { name: 'Log To Card Changelogs', officialFunction: 'changelogs' },
      }
    );
    assert.equal(changelogTeamRes.status, 201);
    const changelogTeamId = changelogTeamRes.data.team.id;

    const inviteSecondRes = await client.request('POST', `/api/teams/${changelogTeamId}/members`, {
      token: owner.token,
      body: { identifier: 'staffcreator', role: 'editor' },
    });
    assert.equal(inviteSecondRes.status, 200);

    // Reject array containing an unverified team
    const rejectMixed = await client.request<{ error: string }>('PATCH', '/api/account', {
      token: member.token,
      body: { affiliatedTeamIds: [officialTeamId, regularRes.data.team.id] },
    });
    assert.equal(rejectMixed.status, 403);

    // Select both Official teams at once
    const setMulti = await client.request<{
      user: {
        affiliatedTeamId: string | null;
        affiliatedTeamIds: string[];
        affiliation: { teamId: string; teamName: string } | null;
        affiliations: Array<{ teamId: string; teamName: string; teamSlug: string }>;
      };
    }>('PATCH', '/api/account', {
      token: member.token,
      body: { affiliatedTeamIds: [officialTeamId, changelogTeamId, officialTeamId] },
    });
    assert.equal(setMulti.status, 200);
    assert.deepEqual(setMulti.data.user.affiliatedTeamIds, [officialTeamId, changelogTeamId]);
    assert.equal(setMulti.data.user.affiliatedTeamId, officialTeamId);
    assert.equal(setMulti.data.user.affiliations.length, 2);

    // Public creator profile exposes both affiliations in order
    const publicCreatorMulti = await client.request<{
      creator: {
        affiliation?: { teamName: string } | null;
        affiliations?: Array<{ teamId: string; teamName: string }>;
      };
    }>('GET', '/api/creators/staffcreator');
    assert.equal(publicCreatorMulti.status, 200);
    assert.equal(publicCreatorMulti.data.creator.affiliation?.teamName, 'Log To Card');
    assert.deepEqual(
      publicCreatorMulti.data.creator.affiliations?.map((a) => a.teamId),
      [officialTeamId, changelogTeamId]
    );

    // Removing member from the first team keeps the second affiliation active
    const removeRes = await client.request(
      'DELETE',
      `/api/teams/${officialTeamId}/members/${member.user.id}`,
      { token: owner.token }
    );
    assert.equal(removeRes.status, 200);

    const publicCreatorAfterFirst = await client.request<{
      creator: {
        affiliation?: { teamId: string; teamName: string } | null;
        affiliations?: Array<{ teamId: string }>;
      };
    }>('GET', '/api/creators/staffcreator');
    assert.equal(publicCreatorAfterFirst.status, 200);
    assert.equal(publicCreatorAfterFirst.data.creator.affiliation?.teamId, changelogTeamId);
    assert.deepEqual(
      publicCreatorAfterFirst.data.creator.affiliations?.map((a) => a.teamId),
      [changelogTeamId]
    );

    // Removing from the second team clears all affiliations
    const removeSecondRes = await client.request(
      'DELETE',
      `/api/teams/${changelogTeamId}/members/${member.user.id}`,
      { token: owner.token }
    );
    assert.equal(removeSecondRes.status, 200);

    const publicCreatorAfter = await client.request<{
      creator: { affiliation?: { teamName: string } | null; affiliations?: unknown[] };
    }>('GET', '/api/creators/staffcreator');
    assert.equal(publicCreatorAfter.status, 200);
    assert.equal(publicCreatorAfter.data.creator.affiliation, null);
    assert.deepEqual(publicCreatorAfter.data.creator.affiliations, []);
  } finally {
    await cleanup();
  }
});
