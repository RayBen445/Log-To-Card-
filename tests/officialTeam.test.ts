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
