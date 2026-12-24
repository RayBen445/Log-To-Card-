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
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'logtocard-plan-admin-'));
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
    user: { id: string; username: string };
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

test('owner admin can assign Business/Pro/Free plans and grant timed Business trials to admins and users', async () => {
  const { client, cleanup } = await createTestServer();
  try {
    const owner = await signup(client, {
      username: 'plan_owner',
      email: 'oladoyeheritage445@gmail.com',
    });
    const delegatedAdmin = await signup(client, {
      username: 'plan_admin',
      email: 'admin2@example.com',
    });
    const regularUser = await signup(client, {
      username: 'plan_user',
      email: 'user@example.com',
    });

    // Promote delegatedAdmin
    const roleRes = await client.request<{ error?: string }>(
      'PATCH',
      `/api/owner/users/${encodeURIComponent(delegatedAdmin.user.id)}/role`,
      { token: owner.token, body: { isAdmin: true } }
    );
    assert.equal(roleRes.status, 200, roleRes.data.error);

    // Regular user cannot change plans
    const forbiddenRes = await client.request<{ error?: string }>(
      'PATCH',
      `/api/owner/users/${encodeURIComponent(regularUser.user.id)}/plan`,
      { token: regularUser.token, body: { plan: 'business' } }
    );
    assert.equal(forbiddenRes.status, 403);

    // Owner grants Business directly to delegated admin
    const adminBiz = await client.request<{
      user: { plan: string; basePlan: string };
      error?: string;
    }>('PATCH', `/api/owner/users/${encodeURIComponent(delegatedAdmin.user.id)}/plan`, {
      token: owner.token,
      body: { plan: 'business' },
    });
    assert.equal(adminBiz.status, 200, adminBiz.data.error);
    assert.equal(adminBiz.data.user.plan, 'business');
    assert.equal(adminBiz.data.user.basePlan, 'business');

    // Delegated admin grants Pro to regular user, then grants timed Business trial
    const userPro = await client.request<{
      user: { plan: string; basePlan: string };
      error?: string;
    }>('PATCH', `/api/owner/users/${encodeURIComponent(regularUser.user.id)}/plan`, {
      token: delegatedAdmin.token,
      body: { plan: 'pro' },
    });
    assert.equal(userPro.status, 200, userPro.data.error);
    assert.equal(userPro.data.user.plan, 'pro');

    const bizTrial = await client.request<{
      plan: string;
      affectedUsers: number;
      expiresAtMs: number;
      error?: string;
    }>('POST', '/api/owner/pro-trials', {
      token: owner.token,
      body: {
        target: 'users',
        plan: 'business',
        days: 14,
        identifiers: ['@plan_user'],
      },
    });
    assert.equal(bizTrial.status, 200, bizTrial.data.error);
    assert.equal(bizTrial.data.plan, 'business');
    assert.equal(bizTrial.data.affectedUsers, 1);

    const listRes = await client.request<{
      users: Array<{
        id: string;
        plan: string;
        basePlan: string;
        businessTrialExpiresAtMs?: number;
      }>;
    }>('GET', '/api/owner/users', { token: owner.token });
    assert.equal(listRes.status, 200);
    const listedAdmin = listRes.data.users.find((u) => u.id === delegatedAdmin.user.id);
    const listedUser = listRes.data.users.find((u) => u.id === regularUser.user.id);
    assert.equal(listedAdmin?.plan, 'business');
    assert.equal(listedAdmin?.basePlan, 'business');
    assert.equal(listedUser?.plan, 'business');
    assert.equal(listedUser?.basePlan, 'pro');
    assert.ok(listedUser?.businessTrialExpiresAtMs && listedUser.businessTrialExpiresAtMs > Date.now());

    // Reverting to starter clears active trials cleanly
    const revert = await client.request<{
      user: { plan: string; basePlan: string };
    }>('PATCH', `/api/owner/users/${encodeURIComponent(regularUser.user.id)}/plan`, {
      token: owner.token,
      body: { plan: 'starter' },
    });
    assert.equal(revert.status, 200);
    assert.equal(revert.data.user.plan, 'starter');

    const listAfter = await client.request<{
      users: Array<{ id: string; plan: string; businessTrialExpiresAtMs?: number }>;
    }>('GET', '/api/owner/users', { token: owner.token });
    const revertedUser = listAfter.data.users.find((u) => u.id === regularUser.user.id);
    assert.equal(revertedUser?.plan, 'starter');
    assert.equal(revertedUser?.businessTrialExpiresAtMs, undefined);

    // Invalid plan rejected
    const badPlan = await client.request<{ error?: string }>(
      'PATCH',
      `/api/owner/users/${encodeURIComponent(regularUser.user.id)}/plan`,
      { token: owner.token, body: { plan: 'enterprise' } }
    );
    assert.equal(badPlan.status, 400);
  } finally {
    await cleanup();
  }
});
