import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';

interface TestClient {
  storePath: string;
  close: () => Promise<void>;
  request: <T = Record<string, unknown>>(
    method: string,
    urlPath: string,
    options?: { token?: string; body?: unknown }
  ) => Promise<{ status: number; data: T }>;
}

async function createTestClient(): Promise<{
  client: TestClient;
  cleanup: () => Promise<void>;
}> {
  const testDir = await fs.mkdtemp(path.join(process.cwd(), '.test-card-comments-'));
  const storePath = path.join(testDir, 'store.json');
  const server = http.createServer(createApiApp({ storePath, disableR2: true }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not start.');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const client: TestClient = {
    storePath,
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
      return {
        status: response.status,
        data: (await response.json()) as T,
      };
    },
  };
  return {
    client,
    async cleanup() {
      await client.close();
      await fs.rm(testDir, { recursive: true, force: true });
    },
  };
}

async function signup(client: TestClient, username: string) {
  const response = await client.request<{
    token: string;
    user: { id: string };
    error?: string;
  }>('POST', '/api/auth/signup', {
    body: {
      username,
      fullName: username,
      email: `${username}@example.com`,
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptedLegalDocuments: true,
    },
  });
  assert.equal(response.status, 201, response.data.error);
  return response.data;
}

test('public card comments are authenticated, server-attributed, and hidden for non-public cards', async () => {
  const { client, cleanup } = await createTestClient();
  try {
    const owner = await signup(client, 'comment_owner');
    const commenter = await signup(client, 'commenter');
    const cardResponse = await client.request<{ card: { id: string }; error?: string }>(
      'POST',
      '/api/cards',
      {
        token: owner.token,
        body: {
          quote: 'An eligible public design',
          author: 'Creator',
          theme: 'midnight-dark',
          font: 'sans',
          aspectRatio: '1:1',
          visibility: 'public',
        },
      }
    );
    assert.equal(cardResponse.status, 201, cardResponse.data.error);
    const cardId = cardResponse.data.card.id;
    const commentsPath = `/api/public-cards/${encodeURIComponent(cardId)}/comments`;

    assert.equal((await client.request('GET', commentsPath)).status, 200);
    assert.equal(
      (await client.request('POST', commentsPath, { body: { text: 'No auth' } })).status,
      401
    );

    const created = await client.request<{
      comment: { id: string; authorUsername: string; text: string };
      error?: string;
    }>('POST', commentsPath, {
      token: commenter.token,
      body: { text: '  Looks great!  ', authorId: owner.user.id, authorUsername: 'forged' },
    });
    assert.equal(created.status, 201, created.data.error);
    assert.equal(created.data.comment.authorUsername, 'commenter');
    assert.equal(created.data.comment.text, 'Looks great!');

    const listed = await client.request<{
      comments: Array<{ id: string; authorUsername: string; text: string }>;
    }>('GET', commentsPath);
    assert.deepEqual(listed.data.comments, [created.data.comment]);

    const secondCard = await client.request<{ card: { id: string } }>('POST', '/api/cards', {
      token: owner.token,
      body: {
        quote: 'A separate public design',
        author: 'Creator',
        theme: 'midnight-dark',
        font: 'sans',
        aspectRatio: '1:1',
        visibility: 'public',
      },
    });
    assert.equal(secondCard.status, 201);
    const secondCommentsPath = `/api/public-cards/${secondCard.data.card.id}/comments`;
    assert.deepEqual(
      (await client.request<{ comments: unknown[] }>('GET', secondCommentsPath)).data.comments,
      []
    );

    const empty = await client.request('POST', commentsPath, {
      token: commenter.token,
      body: { text: '   ' },
    });
    assert.equal(empty.status, 400);
    const tooLong = await client.request('POST', commentsPath, {
      token: commenter.token,
      body: { text: 'x'.repeat(281) },
    });
    assert.equal(tooLong.status, 400);

    for (const visibility of ['private', 'close_friends', 'early_access'] as const) {
      const changed = await client.request<{ error?: string }>('PATCH', `/api/cards/${cardId}`, {
        token: owner.token,
        body: { visibility },
      });
      assert.equal(changed.status, 200, changed.data.error);
      assert.equal((await client.request('GET', commentsPath)).status, 404);
      assert.equal((await client.request('GET', `/api/public-cards/${cardId}`)).status, 404);
      assert.equal(
        (
          await client.request('POST', commentsPath, {
            token: commenter.token,
            body: { text: 'Must not post here' },
          })
        ).status,
        404
      );
    }

    await client.request('PATCH', `/api/cards/${cardId}`, {
      token: owner.token,
      body: { visibility: 'public', archived: true },
    });
    assert.equal((await client.request('GET', commentsPath)).status, 404);

    const persisted = JSON.parse(await fs.readFile(client.storePath, 'utf8')) as {
      cardComments: Array<{ cardId: string; authorId: string; text: string }>;
    };
    assert.equal(persisted.cardComments.length, 1);
    assert.equal(persisted.cardComments[0].cardId, cardId);
    assert.equal(persisted.cardComments[0].authorId, commenter.user.id);
  } finally {
    await cleanup();
  }
});
