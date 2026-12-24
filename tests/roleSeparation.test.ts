import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import { canAccessAdminTab, hasStaffAccess } from '../src/types/roles.ts';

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
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-roles-'));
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

test('admin tab visibility strictly separates Owner, Admin, Moderator, Support, and Member', () => {
  assert.equal(hasStaffAccess('owner'), true);
  assert.equal(hasStaffAccess('admin'), true);
  assert.equal(hasStaffAccess('moderator'), true);
  assert.equal(hasStaffAccess('support'), true);
  assert.equal(hasStaffAccess('user'), false);

  assert.equal(canAccessAdminTab('owner', 'config'), true);
  assert.equal(canAccessAdminTab('admin', 'config'), false);
  assert.equal(canAccessAdminTab('admin', 'codes'), true);
  assert.equal(canAccessAdminTab('admin', 'moderation'), true);
  assert.equal(canAccessAdminTab('moderator', 'moderation'), true);
  assert.equal(canAccessAdminTab('moderator', 'codes'), false);
  assert.equal(canAccessAdminTab('moderator', 'inbox'), false);
  assert.equal(canAccessAdminTab('support', 'inbox'), true);
  assert.equal(canAccessAdminTab('support', 'moderation'), true);
  assert.equal(canAccessAdminTab('support', 'codes'), false);
  assert.equal(canAccessAdminTab('user', 'inbox'), false);
});

test('server RBAC strictly separates Owner, Admin, Moderator, Support, and Member permissions', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signup(client, {
      username: 'role_owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const admin = await signup(client, {
      username: 'role_admin',
      email: 'admin@example.com',
    });
    const mod = await signup(client, {
      username: 'role_mod',
      email: 'mod@example.com',
    });
    const support = await signup(client, {
      username: 'role_support',
      email: 'support@example.com',
    });
    const member = await signup(client, {
      username: 'role_member',
      email: 'member@example.com',
    });

    assert.equal(owner.user.role, 'owner');
    assert.equal(member.user.role, 'user');

    // Only Owner assigns roles
    const assignAdmin = await client.request<{ user: { role: string } }>(
      'PATCH',
      `/api/owner/users/${encodeURIComponent(admin.user.id)}/role`,
      { token: owner.token, body: { role: 'admin' } }
    );
    assert.equal(assignAdmin.status, 200);
    assert.equal(assignAdmin.data.user.role, 'admin');

    const assignMod = await client.request<{ user: { role: string } }>(
      'PATCH',
      `/api/owner/users/${encodeURIComponent(mod.user.id)}/role`,
      { token: owner.token, body: { role: 'moderator' } }
    );
    assert.equal(assignMod.status, 200);
    assert.equal(assignMod.data.user.role, 'moderator');

    const assignSupport = await client.request<{ user: { role: string } }>(
      'PATCH',
      `/api/owner/users/${encodeURIComponent(support.user.id)}/role`,
      { token: owner.token, body: { role: 'support' } }
    );
    assert.equal(assignSupport.status, 200);
    assert.equal(assignSupport.data.user.role, 'support');

    // --- ADMIN boundaries ---
    assert.equal(
      (await client.request('PATCH', `/api/owner/users/${member.user.id}/role`, {
        token: admin.token,
        body: { role: 'moderator' },
      })).status,
      403
    );
    assert.equal(
      (await client.request('GET', '/api/owner/platform-config', { token: admin.token })).status,
      403
    );
    assert.equal(
      (await client.request('GET', '/api/owner/self-entitlements', { token: admin.token })).status,
      403
    );
    assert.equal(
      (await client.request('POST', '/api/owner/credits/adjust', {
        token: admin.token,
        body: { target: 'all', delta: 0.5, reason: 'Blocked all drop' },
      })).status,
      403
    );
    assert.equal(
      (await client.request('POST', '/api/owner/pro-trials', {
        token: admin.token,
        body: { target: 'all', plan: 'business', days: 7 },
      })).status,
      403
    );
    assert.equal(
      (await client.request('POST', '/api/owner/announcements', {
        token: admin.token,
        body: { target: 'all', title: 'Hi', message: 'Everyone' },
      })).status,
      403
    );
    assert.equal(
      (await client.request('PATCH', `/api/owner/users/${owner.user.id}/plan`, {
        token: admin.token,
        body: { plan: 'starter' },
      })).status,
      403
    );
    assert.equal(
      (await client.request('POST', '/api/owner/credits/adjust', {
        token: admin.token,
        body: { target: 'user', username: owner.user.username, delta: 5, reason: 'Nope' },
      })).status,
      403
    );
    // Admin CAN change a regular user's plan & single-user credits
    assert.equal(
      (await client.request('PATCH', `/api/owner/users/${member.user.id}/plan`, {
        token: admin.token,
        body: { plan: 'business' },
      })).status,
      200
    );
    assert.equal(
      (await client.request('POST', '/api/owner/credits/adjust', {
        token: admin.token,
        body: { target: 'user', username: member.user.username, delta: 1, reason: 'Support bonus' },
      })).status,
      200
    );

    // --- MODERATOR boundaries ---
    assert.equal(
      (await client.request('GET', '/api/owner/users', { token: mod.token })).status,
      200
    );
    assert.equal(
      (await client.request('GET', '/api/owner/reports', { token: mod.token })).status,
      200
    );
    assert.equal(
      (await client.request('GET', '/api/owner/messages', { token: mod.token })).status,
      403
    );
    assert.equal(
      (await client.request('PATCH', `/api/owner/users/${member.user.id}/plan`, {
        token: mod.token,
        body: { plan: 'starter' },
      })).status,
      403
    );
    assert.equal(
      (await client.request('GET', '/api/owner/redeem-codes', { token: mod.token })).status,
      403
    );
    // Moderator CAN suspend/reinstate regular members, CANNOT suspend staff
    assert.equal(
      (await client.request('PATCH', `/api/owner/users/${admin.user.id}/moderation`, {
        token: mod.token,
        body: { action: 'suspend', reason: 'Nope' },
      })).status,
      403
    );
    assert.equal(
      (await client.request('PATCH', `/api/owner/users/${member.user.id}/moderation`, {
        token: mod.token,
        body: { action: 'suspend', reason: 'Rule check' },
      })).status,
      200
    );
    assert.equal(
      (await client.request('PATCH', `/api/owner/users/${member.user.id}/moderation`, {
        token: mod.token,
        body: { action: 'reinstate', resetReports: true },
      })).status,
      200
    );

    // --- SUPPORT boundaries ---
    assert.equal(
      (await client.request('GET', '/api/owner/messages', { token: support.token })).status,
      200
    );
    assert.equal(
      (await client.request('GET', '/api/owner/users', { token: support.token })).status,
      200
    );
    assert.equal(
      (await client.request('GET', '/api/owner/appeals', { token: support.token })).status,
      200
    );
    assert.equal(
      (await client.request('DELETE', '/api/owner/messages/msg_fake', { token: support.token })).status,
      403
    );
    assert.equal(
      (await client.request('PATCH', `/api/owner/users/${member.user.id}/moderation`, {
        token: support.token,
        body: { action: 'suspend', reason: 'Nope' },
      })).status,
      403
    );
    assert.equal(
      (await client.request('PATCH', `/api/owner/users/${member.user.id}/plan`, {
        token: support.token,
        body: { plan: 'pro' },
      })).status,
      403
    );

    // --- MEMBER boundaries ---
    assert.equal(
      (await client.request('GET', '/api/owner/users', { token: member.token })).status,
      403
    );
    assert.equal(
      (await client.request('GET', '/api/owner/messages', { token: member.token })).status,
      403
    );
  } finally {
    await cleanup();
  }
});
