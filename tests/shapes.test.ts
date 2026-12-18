import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { createApiApp } from '../server/createApp.ts';
import { getR2FolderPrefix } from '../server/r2Storage.ts';
import { normalizeCardShapes } from '../src/types/card.ts';
import { drawCardShapes } from '../src/utils/exportCardPng.ts';

test('shape normalization safely bounds persisted element properties', () => {
  const [shape] = normalizeCardShapes([
    {
      id: 'hero_shape',
      type: 'heart',
      x: 120,
      y: -2,
      width: 140,
      height: 0,
      rotation: 240,
      fillColor: 'url(javascript:alert(1))',
      borderColor: '#12AB34',
      borderWidth: 40,
      borderStyle: 'dashed',
      opacity: -1,
    },
  ]);
  assert.equal(shape.type, 'heart');
  assert.equal(shape.x, 100);
  assert.equal(shape.y, 0);
  assert.equal(shape.width, 100);
  assert.equal(shape.height, 0.6);
  assert.equal(shape.rotation, 180);
  assert.equal(shape.fillColor, '#60A5FA');
  assert.equal(shape.borderColor, '#12AB34');
  assert.equal(shape.borderWidth, 20);
  assert.equal(shape.borderStyle, 'dashed');
  assert.equal(shape.opacity, 0);
  assert.equal(normalizeCardShapes([{ type: 'unknown' }])[0].type, 'rectangle');
  assert.equal(normalizeCardShapes(Array.from({ length: 40 }, () => ({ type: 'circle' }))).length, 30);
});

test('card shape canvas renderer draws visible shapes in order and skips hidden elements', () => {
  const fills: string[] = [];
  const draws: string[] = [];
  let activeFill = '';
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    setLineDash() {},
    beginPath() {},
    ellipse() { draws.push('ellipse'); },
    roundRect() { draws.push('roundRect'); },
    moveTo() {},
    lineTo() {},
    bezierCurveTo() {},
    closePath() {},
    fill() { fills.push(activeFill); },
    stroke() {},
    get fillStyle() { return activeFill; },
    set fillStyle(value: string) { activeFill = value; },
    strokeStyle: '',
    lineWidth: 0,
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
  drawCardShapes(ctx, [
    { ...normalizeCardShapes([{ id: 'first', type: 'circle', fillColor: '#FF0000' }])[0] },
    { ...normalizeCardShapes([{ id: 'hidden', type: 'rectangle', visible: false }])[0] },
    { ...normalizeCardShapes([{ id: 'last', type: 'rounded-rectangle', fillColor: '#00FF00' }])[0] },
  ], 1200, 800);
  assert.deepEqual(draws, ['ellipse', 'roundRect']);
  assert.deepEqual(fills, ['#FF0000', '#00FF00']);
});

test('shape elements survive server create, public read, update, and version restore', async () => {
  const storePath = path.resolve('tests', `.shapes-store-${process.pid}.json`);
  const app = createApiApp({ storePath, disableR2: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const request = async <T>(method: string, url: string, body?: unknown, token?: string) => {
    const response = await fetch(`${baseUrl}${url}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() as T };
  };
  try {
    const signup = await request<{ token: string; user: { id: string } }>('POST', '/api/auth/signup', {
      username: `shape_${process.pid}`,
      fullName: 'Shape Creator',
      email: `shape-${process.pid}@example.com`,
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptedLegalDocuments: true,
    });
    assert.equal(signup.status, 201);
    const token = signup.data.token;
    const imageName = `asset-${Date.now()}-aabbccddeeff.png`;
    const imageLayer = {
      id: 'foreground',
      name: 'Photo',
      imageUrl: `/api/assets/${signup.data.user.id}/${imageName}`,
      assetKey: `${getR2FolderPrefix()}/assets_${signup.data.user.id}/${imageName}`,
      x: 25,
      y: 35,
      width: 40,
      height: 50,
      fit: 'contain',
      rotation: 20,
      opacity: 0.75,
      effects: {
        blur: 2,
        brightness: 110,
        contrast: 95,
        saturation: 125,
        grayscale: 10,
        overlayColor: '#112233',
        overlayOpacity: 0.2,
      },
    };
    const created = await request<{ card: { id: string; shapes: Array<{ id: string; x: number; fillColor: string }>; imageMedia: { imageLayers: Array<{ id: string; x: number; effects: { grayscale: number } }> } } }>(
      'POST',
      '/api/cards',
      {
        quote: 'Shapes persist',
        visibility: 'public',
        shapes: [{ id: 'badge', type: 'star', x: 120, fillColor: '#FACC15', opacity: 0.7 }],
        imageMedia: { imageLayers: [imageLayer] },
      },
      token
    );
    assert.equal(created.status, 201);
    assert.equal(created.data.card.shapes[0].x, 100);
    assert.equal(created.data.card.shapes[0].fillColor, '#FACC15');
    assert.equal(created.data.card.imageMedia.imageLayers[0].x, 25);
    assert.equal(created.data.card.imageMedia.imageLayers[0].effects.grayscale, 10);
    const rejectedForeignLayer = await request<{ error: string }>(
      'POST',
      '/api/cards',
      {
        quote: 'Foreign asset is rejected',
        imageMedia: {
          imageLayers: [{
            ...imageLayer,
            imageUrl: imageLayer.imageUrl.replace(signup.data.user.id, 'other-user'),
            assetKey: imageLayer.assetKey.replace(signup.data.user.id, 'other-user'),
          }],
        },
      },
      token
    );
    assert.equal(rejectedForeignLayer.status, 400);
    const publicCard = await request<{ card: { shapes: Array<{ id: string }> } }>(
      'GET',
      `/api/public-cards/${created.data.card.id}`
    );
    assert.equal(publicCard.data.card.shapes[0].id, 'badge');
    const updated = await request<{ card: { versions: Array<{ versionId: string }> } }>(
      'PUT',
      `/api/cards/${created.data.card.id}`,
      { quote: 'Updated', shapes: [], imageMedia: { imageLayers: [] } },
      token
    );
    assert.equal(updated.status, 200);
    const restored = await request<{ card: { quote: string; shapes: Array<{ id: string }>; imageMedia: { imageLayers: Array<{ id: string; rotation: number; effects: { overlayColor?: string } }> } } }>(
      'POST',
      `/api/cards/${created.data.card.id}/restore-version`,
      { versionId: updated.data.card.versions[0].versionId },
      token
    );
    assert.equal(restored.data.card.quote, 'Shapes persist');
    assert.equal(restored.data.card.shapes[0].id, 'badge');
    assert.equal(restored.data.card.imageMedia.imageLayers[0].id, 'foreground');
    assert.equal(restored.data.card.imageMedia.imageLayers[0].rotation, 20);
    assert.equal(restored.data.card.imageMedia.imageLayers[0].effects.overlayColor, '#112233');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
    await fs.rm(storePath, { force: true });
    await fs.rm(`${storePath}.tmp`, { force: true });
  }
});
