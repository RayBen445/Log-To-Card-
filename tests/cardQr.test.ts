import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import { resolveCardQrUrl } from '../src/utils/exportCardPng';

test('resolveCardQrUrl resolves valid card and scratch permalinks', () => {
  assert.equal(
    resolveCardQrUrl('/c/card_abc123'),
    'https://logtocard.kontyra.name.ng/c/card_abc123'
  );
  assert.equal(
    resolveCardQrUrl('/scratch/scr_99'),
    'https://logtocard.kontyra.name.ng/scratch/scr_99'
  );
  assert.equal(
    resolveCardQrUrl('https://logtocard.kontyra.name.ng/c/card_xyz'),
    'https://logtocard.kontyra.name.ng/c/card_xyz'
  );
});

test('resolveCardQrUrl never falls back to /studio or unsafe URLs', () => {
  assert.equal(resolveCardQrUrl(undefined), null);
  assert.equal(resolveCardQrUrl(null), null);
  assert.equal(resolveCardQrUrl(''), null);
  assert.equal(resolveCardQrUrl('   '), null);
  assert.equal(resolveCardQrUrl('javascript:alert(1)'), null);
  assert.equal(resolveCardQrUrl('//evil.example/c/123'), null);
  assert.equal(resolveCardQrUrl('not a url'), null);
});

test('QR matrix center logo cutout stays well below Error Correction H capacity', () => {
  const sampleUrls = [
    'https://logtocard.kontyra.name.ng/c/card_1234567890',
    'https://logtocard.kontyra.name.ng/scratch/scr_1234567890abcdef',
    'https://example-preview-host.run.app/c/12345678-1234-1234-1234-1234567890ab',
  ];
  for (const url of sampleUrls) {
    const qr = QRCode.create(url, { errorCorrectionLevel: 'H' });
    const moduleCount = qr.modules.size;
    const totalModules = moduleCount + 4 * 2;
    const moduleSize = 512 / totalModules;
    const logoPlateSize = Math.round(512 * 0.18);
    const logoHalf = logoPlateSize / 2 + moduleSize * 0.5;
    const occludedSideModules = (logoHalf * 2) / moduleSize;
    const occludedRatio = (occludedSideModules * occludedSideModules) / (moduleCount * moduleCount);
    assert.ok(
      occludedRatio < 0.1,
      `Expected center logo occlusion < 10% for ${url}, got ${(occludedRatio * 100).toFixed(1)}%`
    );
  }
});
