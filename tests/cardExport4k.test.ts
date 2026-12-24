import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_4K_LONG_EDGE_PX,
  CARD_MAX_CANVAS_AREA_PX,
  CARD_MAX_CANVAS_SIDE_PX,
  getCardExportDimensions,
} from '../src/types/card';

test('4K HD preset scales every standard aspect ratio to 3840px long edge', () => {
  const square = getCardExportDimensions('1:1', undefined, { resolutionPreset: '4k' });
  assert.equal(square.width, 3840);
  assert.equal(square.height, 3840);
  assert.equal(square.is4k, true);

  const wide = getCardExportDimensions('16:9', undefined, { resolutionPreset: '4k' });
  assert.equal(wide.width, 3840);
  assert.equal(wide.height, 2160);

  const portrait = getCardExportDimensions('4:5', undefined, { resolutionPreset: '4k' });
  assert.equal(portrait.width, 3072);
  assert.equal(portrait.height, 3840);

  const story = getCardExportDimensions('9:16', undefined, { resolutionPreset: '4k' });
  assert.equal(story.width, 2160);
  assert.equal(story.height, 3840);
});

test('4K HD preset preserves custom aspect ratios within browser canvas limits', () => {
  const banner = getCardExportDimensions(
    'custom',
    { width: 2400, height: 800 },
    { resolutionPreset: '4k' }
  );
  assert.equal(banner.width, CARD_4K_LONG_EDGE_PX);
  assert.equal(banner.height, 1280);
  assert.ok(banner.width <= CARD_MAX_CANVAS_SIDE_PX);
  assert.ok(banner.width * banner.height <= CARD_MAX_CANVAS_AREA_PX);
});

test('standard scale presets 1x–4x remain unchanged', () => {
  assert.deepEqual(
    (() => {
      const d = getCardExportDimensions('16:9', undefined, { scale: 1 });
      return [d.width, d.height, d.is4k];
    })(),
    [1600, 900, false]
  );
  assert.deepEqual(
    (() => {
      const d = getCardExportDimensions('1:1', undefined, { scale: 4 });
      return [d.width, d.height, d.is4k];
    })(),
    [4800, 4800, false]
  );
});
