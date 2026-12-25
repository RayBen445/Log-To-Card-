import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import type { StoreData } from '../server/storeTypes.ts';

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
  storePath: string;
  cleanup: () => Promise<void>;
}> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-recovery-test-'));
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

test('recovery link RBAC, single-use reset, and passwordless notification clearing', async () => {
  const { client, storePath, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'ownerrec',
      fullName: 'Primary Owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const admin = await signupUser(client, {
      username: 'adminrec',
      fullName: 'Admin User',
      email: 'admin@example.com',
    });
    const support = await signupUser(client, {
      username: 'supportrec',
      fullName: 'Support User',
      email: 'support@example.com',
    });
    const member = await signupUser(client, {
      username: 'memberrec',
      fullName: 'Member User',
      email: 'member@example.com',
    });

    await client.request('PATCH', `/api/owner/users/${admin.user.id}/role`, {
      token: owner.token,
      body: { role: 'admin', isAdmin: true },
    });
    await client.request('PATCH', `/api/owner/users/${support.user.id}/role`, {
      token: owner.token,
      body: { role: 'support' },
    });

    // Simulate passwordless account (e.g., Google / Kontyra sign-up)
    const rawStore = JSON.parse(await fs.readFile(storePath, 'utf8')) as StoreData;
    const memberRec = rawStore.users.find((u) => u.id === member.user.id);
    assert.ok(memberRec);
    memberRec.passwordHash = '';
    memberRec.salt = '';
    memberRec.provider = 'google';
    await fs.writeFile(storePath, JSON.stringify(rawStore, null, 2));

    // Fetching notifications automatically creates a set_password_reminder notification
    const notifBefore = await client.request<{
      notifications: Array<{ type: string; referenceId?: string }>;
    }>('GET', '/api/notifications', { token: member.token });
    assert.equal(notifBefore.status, 200);
    assert.ok(
      notifBefore.data.notifications.some(
        (n) => n.type === 'account_security' && n.referenceId === 'set_password_reminder'
      )
    );

    // RBAC checks
    const supportOnAdmin = await client.request(
      'POST',
      `/api/owner/users/${admin.user.id}/recovery-link`,
      { token: support.token }
    );
    assert.equal(supportOnAdmin.status, 403);

    const adminOnOwner = await client.request(
      'POST',
      `/api/owner/users/${owner.user.id}/recovery-link`,
      { token: admin.token }
    );
    assert.equal(adminOnOwner.status, 403);

    // Support can issue a recovery link for a standard member
    const linkRes = await client.request<{
      ok: boolean;
      resetUrl: string;
      username: string;
      expiresAtMs: number;
    }>('POST', `/api/owner/users/${member.user.id}/recovery-link`, {
      token: support.token,
    });
    assert.equal(linkRes.status, 200);
    assert.equal(linkRes.data.ok, true);
    assert.equal(linkRes.data.username, member.user.username);
    const parsedUrl = new URL(linkRes.data.resetUrl);
    const recoveryToken = parsedUrl.searchParams.get('token') || '';
    assert.ok(recoveryToken.length >= 16);

    // Validate token
    const validateRes = await client.request<{ valid: boolean; username: string }>(
      'GET',
      `/api/auth/recovery-link/validate?token=${encodeURIComponent(recoveryToken)}`
    );
    assert.equal(validateRes.status, 200);
    assert.equal(validateRes.data.valid, true);
    assert.equal(validateRes.data.username, member.user.username);

    // Complete password reset
    const completeRes = await client.request<{
      ok: boolean;
      token: string;
      user: { hasPassword?: boolean };
    }>('POST', '/api/auth/recovery-link/complete', {
      body: {
        token: recoveryToken,
        newPassword: 'NewPassword456',
        confirmPassword: 'NewPassword456',
      },
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.ok, true);
    assert.equal(completeRes.data.user.hasPassword, true);

    // Single-use replay fails
    const replayRes = await client.request('POST', '/api/auth/recovery-link/complete', {
      body: {
        token: recoveryToken,
        newPassword: 'AnotherPassword789',
        confirmPassword: 'AnotherPassword789',
      },
    });
    assert.equal(replayRes.status, 404);

    // Sign in with new password succeeds
    const signInRes = await client.request<{ token: string }>('POST', '/api/auth/signin', {
      body: {
        mode: 'username',
        identifier: member.user.username,
        password: 'NewPassword456',
      },
    });
    assert.equal(signInRes.status, 200);
    assert.ok(signInRes.data.token);

    // Reminder notification cleared
    const notifAfter = await client.request<{
      notifications: Array<{ referenceId?: string }>;
    }>('GET', '/api/notifications', { token: completeRes.data.token });
    assert.equal(notifAfter.status, 200);
    assert.ok(
      !notifAfter.data.notifications.some((n) => n.referenceId === 'set_password_reminder')
    );
  } finally {
    await cleanup();
  }
});

test('owner can edit foundedLabel on official teams and it reflects publicly', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signupUser(client, {
      username: 'foundedowner',
      fullName: 'Primary Owner',
      email: 'oladoyeheritage445@gmail.com',
    });

    const createRes = await client.request<{ team: { id: string; slug: string } }>(
      'POST',
      '/api/owner/teams/official',
      {
        token: owner.token,
        body: {
          name: 'LogToCard Official',
          slug: 'logtocard-official',
          officialFunction: 'platform',
          officialBadge: 'gold',
          assignToLogtocard: true,
        },
      }
    );
    assert.equal(createRes.status, 201);
    const { id, slug } = createRes.data.team;

    const patchRes = await client.request<{ team: { foundedLabel: string } }>(
      'PATCH',
      `/api/owner/teams/${id}/verification`,
      {
        token: owner.token,
        body: { foundedLabel: 'Dec 24, 2026' },
      }
    );
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.team.foundedLabel, 'Dec 24, 2026');

    const adminTeams = await client.request<{ teams: Array<{ id: string; foundedLabel?: string }> }>(
      'GET',
      '/api/owner/teams',
      { token: owner.token }
    );
    assert.equal(adminTeams.status, 200);
    assert.equal(adminTeams.data.teams.find((t) => t.id === id)?.foundedLabel, 'Dec 24, 2026');

    const pubTeam = await client.request<{ team: { foundedLabel?: string } }>(
      'GET',
      `/api/public-teams/${slug}`
    );
    assert.equal(pubTeam.status, 200);
    assert.equal(pubTeam.data.team.foundedLabel, 'Dec 24, 2026');
  } finally {
    await cleanup();
  }
});
