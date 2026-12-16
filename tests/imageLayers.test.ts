import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCardImageLayers } from '../src/types/card.ts';
import { isOwnedCardImageLayer } from '../server/cardImageLayers.ts';
import { drawCardImageLayers } from '../src/utils/exportCardPng.ts';

const imageUrl = '/api/assets/user-123/asset-1734000000000-aabbccddeeff.png';
const assetKey = 'logtocard/assets_user-123/asset-1734000000000-aabbccddeeff.png';

test('image layer normalization keeps all composition values and clamps unsafe ranges', () => {
  const [layer] = normalizeCardImageLayers([{
    id: 'hero',
    name: 'Photo',
    imageUrl,
    assetKey,
    x: 120,
    y: -10,
    width: 240,
    height: 45,
    fit: 'contain',
    rotation: 725,
    opacity: 0.6,
    effects: {
      blur: 30,
      brightness: 135,
      contrast: 80,
      saturation: 150,
      grayscale: 25,
      overlayColor: '#112233',
      overlayOpacity: 0.3,
    },
  }]);

  assert.ok(layer);
  assert.equal(layer.imageUrl, imageUrl);
  assert.equal(layer.assetKey, assetKey);
  assert.deepEqual(
    [layer.x, layer.y, layer.width, layer.height, layer.rotation, layer.opacity, layer.fit],
    [100, 0, 200, 45, 360, 0.6, 'contain']
  );
  assert.deepEqual(layer.effects, {
    blur: 24,
    brightness: 135,
    contrast: 80,
    saturation: 150,
    grayscale: 25,
    overlayColor: '#112233',
    overlayOpacity: 0.3,
  });
});

test('image layer ownership requires exact owner URL and matching uploaded asset key', () => {
  assert.equal(isOwnedCardImageLayer(imageUrl, assetKey, 'user-123', 'logtocard'), true);
  assert.equal(isOwnedCardImageLayer(imageUrl, assetKey, 'someone-else', 'logtocard'), false);
  assert.equal(
    isOwnedCardImageLayer('/api/assets/user-123/other.png', assetKey, 'user-123', 'logtocard'),
    false
  );
  assert.equal(
    isOwnedCardImageLayer(imageUrl, 'logtocard/assets_other/asset-1734000000000-aabbccddeeff.png', 'user-123', 'logtocard'),
    false
  );
  assert.equal(
    isOwnedCardImageLayer(`${imageUrl}?remote=https://example.com/image.png`, assetKey, 'user-123', 'logtocard'),
    false
  );
});

test('PNG image layer renderer applies crop, transforms, visual effects, and overlay', async () => {
  const priorImage = globalThis.Image;
  const source = normalizeCardImageLayers([{
    id: 'hero',
    imageUrl,
    assetKey,
    x: 25,
    y: 75,
    width: 50,
    height: 25,
    fit: 'cover',
    rotation: 90,
    opacity: 0.5,
    effects: {
      blur: 4,
      brightness: 120,
      contrast: 90,
      saturation: 150,
      grayscale: 20,
      overlayColor: '#112233',
      overlayOpacity: 0.25,
    },
  }])[0];
  const imageDraws: unknown[][] = [];
  const filters: string[] = [];
  const rects: unknown[][] = [];
  let activeFilter = '';
  class TestImage {
    naturalWidth = 200;
    naturalHeight = 100;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) { this.onload?.(); }
  }
  globalThis.Image = TestImage as unknown as typeof Image;
  const ctx = {
    globalAlpha: 1,
    get filter() { return activeFilter; },
    set filter(value: string) { activeFilter = value; },
    fillStyle: '',
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    beginPath() {},
    rect(...args: unknown[]) { rects.push(args); },
    clip() {},
    drawImage(...args: unknown[]) { imageDraws.push(args); filters.push(activeFilter); },
    fillRect(...args: unknown[]) { rects.push(args); },
  } as unknown as CanvasRenderingContext2D;
  try {
    await drawCardImageLayers(ctx, {
      imageMedia: { imageLayers: [source] },
    } as never, 1200, 800);
  } finally {
    globalThis.Image = priorImage;
  }
  assert.equal(imageDraws.length, 1);
  assert.deepEqual(imageDraws[0].slice(1), [-300, -150, 600, 300]);
  assert.match(filters[0], /blur\(4px\).*brightness\(120%\).*grayscale\(20%\)/);
  assert.deepEqual(rects[0], [-300, -100, 600, 200]);
  assert.deepEqual(rects[1], [-300, -100, 600, 200]);
});
