import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import { canAccessAdminTab } from '../src/types/roles.ts';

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
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-official-'));
  const storePath = path.join(tempDir, 'store.json');
  const app = createApiApp({ storePath, disableR2: true });
  const server = http.createServer(app);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to start test HTTP server.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const client: TestClient = {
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
      const text = await response.text();
      return {
        status: response.status,
        data: text ? (JSON.parse(text) as T) : ({} as T),
      };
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

async function signup(
  client: TestClient,
  input: { username: string; email: string }
) {
  const res = await client.request<{
    token: string;
    user: { id: string; username: string; role?: string };
    error?: string;
  }>('POST', '/api/auth/signup', {
    body: {
      username: input.username,
      fullName: input.username,
      email: input.email,
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptedLegalDocuments: true,
    },
  });
  assert.equal(res.status, 201, res.data.error);
  return res.data;
}

test('official account admin tab is restricted strictly to Owner', () => {
  assert.equal(canAccessAdminTab('owner', 'official'), true);
  assert.equal(canAccessAdminTab('admin', 'official'), false);
  assert.equal(canAccessAdminTab('moderator', 'official'), false);
  assert.equal(canAccessAdminTab('support', 'official'), false);
  assert.equal(canAccessAdminTab('user', 'official'), false);
});

test('Owner can manage @logtocard branding, links, and affiliations while non-owners get 403', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signup(client, {
      username: 'official_owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const admin = await signup(client, {
      username: 'official_admin',
      email: 'admin@example.com',
    });
    const mod = await signup(client, {
      username: 'official_mod',
      email: 'mod@example.com',
    });
    const support = await signup(client, {
      username: 'official_support',
      email: 'support@example.com',
    });
    const member = await signup(client, {
      username: 'official_member',
      email: 'member@example.com',
    });

    await client.request('PATCH', `/api/owner/users/${admin.user.id}/role`, {
      token: owner.token,
      body: { role: 'admin' },
    });
    await client.request('PATCH', `/api/owner/users/${mod.user.id}/role`, {
      token: owner.token,
      body: { role: 'moderator' },
    });
    await client.request('PATCH', `/api/owner/users/${support.user.id}/role`, {
      token: owner.token,
      body: { role: 'support' },
    });

    for (const nonOwner of [admin, mod, support, member]) {
      assert.equal(
        (await client.request('GET', '/api/owner/official-account', { token: nonOwner.token }))
          .status,
        403
      );
      assert.equal(
        (
          await client.request('PATCH', '/api/owner/official-account', {
            token: nonOwner.token,
            body: { bio: 'Unauthorized edit' },
          })
        ).status,
        403
      );
    }

    // Create an official team owned by someone else (testing exemption for @logtocard)
    const createTeam = await client.request<{
      team: { id: string; name: string; slug: string };
      error?: string;
    }>('POST', '/api/owner/teams/official', {
      token: owner.token,
      body: {
        name: 'Kontyra HQ',
        slug: 'kontyra-hq',
        officialBadge: 'gold',
        officialFunction: 'brand',
        assignToLogtocard: false,
      },
    });
    assert.equal(createTeam.status, 201, createTeam.data.error);

    // Owner fetches @logtocard account and sees eligible team
    const initial = await client.request<{
      account: { username: string; isVerified: boolean };
      availableTeams: Array<{ id: string; name: string }>;
    }>('GET', '/api/owner/official-account', { token: owner.token });
    assert.equal(initial.status, 200);
    assert.equal(initial.data.account.username, 'logtocard');
    assert.equal(initial.data.account.isVerified, true);
    assert.ok(initial.data.availableTeams.some((t) => t.id === createTeam.data.team.id));

    // Reject unsafe non-HTTPS logo URL
    const badLogo = await client.request('PATCH', '/api/owner/official-account', {
      token: owner.token,
      body: { profilePhotoUrl: 'http://insecure.example.com/logo.png' },
    });
    assert.equal(badLogo.status, 400);

    // Owner updates branding, links, verified label, seal, and team affiliation
    const updated = await client.request<{
      account: {
        fullName: string;
        bio: string;
        customWatermark: string;
        profilePhotoUrl: string;
        coverPhotoUrl: string;
        coverPhotoPosition: string;
        verifiedSinceLabel: string;
        preferredCardBadge: string | null;
        socialLinks: { website?: string; x?: string; linkedin?: string };
        affiliatedTeamIds: string[];
        affiliations: Array<{ teamId: string; teamName: string; isOfficial: boolean }>;
      };
      error?: string;
    }>('PATCH', '/api/owner/official-account', {
      token: owner.token,
      body: {
        fullName: 'LogToCard Official',
        bio: 'Official dispatches, brand kits, and card design updates.',
        customWatermark: 'LogToCard Official',
        profilePhotoUrl: 'https://cdn.example.com/logtocard-logo.png',
        coverPhotoUrl: 'https://cdn.example.com/logtocard-cover.png',
        coverPhotoPosition: 'top',
        verifiedSinceLabel: 'Verified since Dec 2026',
        preferredCardBadge: 'official',
        socialLinks: {
          website: 'https://logtocard.com',
          x: 'https://x.com/logtocard',
          linkedin: 'https://linkedin.com/company/logtocard',
        },
        affiliatedTeamIds: [createTeam.data.team.id],
      },
    });
    assert.equal(updated.status, 200, updated.data.error);
    assert.equal(updated.data.account.fullName, 'LogToCard Official');
    assert.equal(updated.data.account.profilePhotoUrl, 'https://cdn.example.com/logtocard-logo.png');
    assert.equal(updated.data.account.coverPhotoPosition, 'top');
    assert.deepEqual(updated.data.account.affiliatedTeamIds, [createTeam.data.team.id]);
    assert.equal(updated.data.account.affiliations.length, 1);
    assert.equal(updated.data.account.affiliations[0].teamName, 'Kontyra HQ');

    // Public profile reflects the updates live, including watermark fallback on @logtocard cards
    const publicProfile = await client.request<{
      creator: {
        username: string;
        fullName: string;
        bio: string;
        profilePhotoUrl: string;
        coverPhotoUrl: string;
        coverPhotoPosition: string;
        verifiedSinceLabel?: string;
        customWatermark?: string;
        socialLinks: { website?: string; x?: string; linkedin?: string };
        affiliations: Array<{ teamId: string; teamName: string }>;
      };
    }>('GET', '/api/creators/logtocard');
    assert.equal(publicProfile.status, 200);
    assert.equal(publicProfile.data.creator.fullName, 'LogToCard Official');
    assert.equal(publicProfile.data.creator.customWatermark, 'LogToCard Official');
    assert.equal(
      publicProfile.data.creator.profilePhotoUrl,
      'https://cdn.example.com/logtocard-logo.png'
    );
    assert.equal(
      publicProfile.data.creator.coverPhotoUrl,
      'https://cdn.example.com/logtocard-cover.png'
    );
    assert.equal(publicProfile.data.creator.coverPhotoPosition, 'top');
    assert.equal(publicProfile.data.creator.verifiedSinceLabel, 'Verified since Dec 2026');
    assert.equal(publicProfile.data.creator.socialLinks.website, 'https://logtocard.com/');
    assert.equal(publicProfile.data.creator.affiliations.length, 1);
    assert.equal(publicProfile.data.creator.affiliations[0].teamName, 'Kontyra HQ');
  } finally {
    await cleanup();
  }
});
