import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

const BASE_DATA_DIR = process.env['VERCEL']
  ? path.resolve(os.tmpdir(), 'logtocard-data')
  : path.resolve(process.cwd(), '.data');
const MEDIA_DIR = path.resolve(BASE_DATA_DIR, 'media');
const DEFAULT_R2_ACCOUNT_ID = '84bfebd0dbc3becf3f631b4b1a6720ef';
const DEFAULT_R2_BUCKET_NAME = 'kontyra-media';
const DEFAULT_R2_FOLDER = 'logtocard';
const DEFAULT_R2_PUBLIC_URL = 'https://pub-ca36ec775bc2411db57b100352558ed3.r2.dev';

export function sanitizeSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function getR2FolderPrefix(): string {
  return (
    sanitizeSegment(process.env['R2_FOLDER_PREFIX'] || DEFAULT_R2_FOLDER) ||
    DEFAULT_R2_FOLDER
  );
}

function getR2Env() {
  const rawAccountId = (process.env['R2_ACCOUNT_ID'] || DEFAULT_R2_ACCOUNT_ID).trim();
  const accountId = sanitizeSegment(rawAccountId) || DEFAULT_R2_ACCOUNT_ID;
  const accessKeyId = (process.env['R2_ACCESS_KEY_ID'] || '').trim();
  const secretAccessKey = (process.env['R2_SECRET_ACCESS_KEY'] || '').trim();
  const apiToken = (
    process.env['R2_API_TOKEN'] ||
    process.env['CLOUDFLARE_API_TOKEN'] ||
    ''
  ).trim();
  const rawBucket = (process.env['R2_BUCKET_NAME'] || DEFAULT_R2_BUCKET_NAME).trim();
  const bucketName = sanitizeSegment(rawBucket) || DEFAULT_R2_BUCKET_NAME;
  const publicUrl = (process.env['R2_PUBLIC_URL'] || DEFAULT_R2_PUBLIC_URL)
    .trim()
    .replace(/\/+$/, '');
  const folderPrefix = getR2FolderPrefix();
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    apiToken,
    bucketName,
    publicUrl,
    folderPrefix,
  };
}

export function isR2Configured(): boolean {
  const { accountId, accessKeyId, secretAccessKey, apiToken, bucketName } = getR2Env();
  const hasS3Keys = Boolean(accessKeyId && secretAccessKey);
  const hasApiToken = Boolean(apiToken);
  return Boolean(accountId && bucketName && (hasS3Keys || hasApiToken));
}

export function getR2PublicMeta() {
  const { bucketName, folderPrefix, publicUrl } = getR2Env();
  return {
    r2Configured: isR2Configured(),
    publicUrlConfigured: Boolean(publicUrl && publicUrl.startsWith('https://')),
    bucketName,
    folderPrefix,
  };
}

export function isOwnedImageKey(imageKey: string, ownerId: string): boolean {
  const safeOwner = sanitizeSegment(ownerId);
  if (!safeOwner || !imageKey) return false;
  const folder = getR2FolderPrefix();
  return (
    imageKey.startsWith(`${folder}/${safeOwner}/`) ||
    imageKey.startsWith(`cards/${safeOwner}/`)
  );
}

/**
 * Mirrors a static brand asset (e.g. the social share card) into R2 under the
 * app folder and returns its public URL. Skips the upload when the object is
 * already publicly reachable so repeated cold starts stay cheap.
 */
export async function ensurePublicBrandAsset(
  relativeKey: string,
  buffer: Buffer,
  contentType: string
): Promise<{ publicUrl: string; uploaded: boolean } | null> {
  const cleanRelative = relativeKey
    .replace(/^\/+/, '')
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9/_.-]/g, '');
  if (!cleanRelative) return null;

  const { accountId, apiToken, bucketName, publicUrl, folderPrefix } = getR2Env();
  const key = `${folderPrefix}/${cleanRelative}`;
  const publicObjectUrl = `${publicUrl}/${key}`;

  try {
    const probe = await fetch(publicObjectUrl, {
      method: 'HEAD',
      signal: AbortSignal.timeout(4000),
    });
    if (probe.ok) return { publicUrl: publicObjectUrl, uploaded: false };
  } catch {
    // Public probe is best-effort; fall through to the upload attempt.
  }

  const r2 = getR2Client();
  if (r2) {
    try {
      await r2.client.send(
        new PutObjectCommand({
          Bucket: r2.bucketName,
          Key: key,
          Body: buffer,
          ContentType: contentType,
          CacheControl: 'public, max-age=86400',
        }),
        { abortSignal: AbortSignal.timeout(9000) }
      );
      return { publicUrl: publicObjectUrl, uploaded: true };
    } catch (err) {
      console.warn('R2 brand asset upload failed:', err);
    }
  }

  if (apiToken && accountId && bucketName) {
    try {
      const restUrl = buildRestObjectUrl(accountId, bucketName, key);
      const resp = await fetch(restUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=86400',
        },
        body: new Uint8Array(buffer),
        signal: AbortSignal.timeout(9000),
      });
      if (resp.ok) return { publicUrl: publicObjectUrl, uploaded: true };
    } catch (err) {
      console.warn('R2 brand asset REST upload failed:', err);
    }
  }

  return null;
}

let cachedClient: S3Client | null = null;
let cachedConfigSig = '';
let ensuredFolderKey = '';

function getR2Client(): {
  client: S3Client;
  bucketName: string;
  publicUrl: string;
  folderPrefix: string;
} | null {
  const { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl, folderPrefix } =
    getR2Env();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }

  const sig = `${accountId}:${accessKeyId}:${bucketName}`;
  if (!cachedClient || cachedConfigSig !== sig) {
    cachedClient = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
    cachedConfigSig = sig;
    ensuredFolderKey = '';
  }

  return { client: cachedClient, bucketName, publicUrl, folderPrefix };
}

function buildRestObjectUrl(
  accountId: string,
  bucketName: string,
  objectKey: string
): string {
  const encodedKey = objectKey
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId
  )}/r2/buckets/${encodeURIComponent(bucketName)}/objects/${encodedKey}`;
}

async function ensureR2FolderViaS3(
  client: S3Client,
  bucketName: string,
  folderPrefix: string
): Promise<boolean> {
  const folderKey = `${folderPrefix}/`;
  const markerSig = `${bucketName}:${folderKey}`;
  if (ensuredFolderKey === markerSig) return true;
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: folderKey,
        Body: Buffer.alloc(0),
        ContentType: 'application/x-directory',
      }),
      { abortSignal: AbortSignal.timeout(9000) }
    );
    ensuredFolderKey = markerSig;
    return true;
  } catch (err) {
    console.warn('Could not create R2 S3 folder marker:', err);
    return false;
  }
}

async function ensureR2FolderViaRest(
  accountId: string,
  bucketName: string,
  folderPrefix: string,
  apiToken: string
): Promise<boolean> {
  const folderKey = `${folderPrefix}/`;
  const markerSig = `${bucketName}:${folderKey}`;
  if (ensuredFolderKey === markerSig) return true;
  try {
    const restUrl = `${buildRestObjectUrl(accountId, bucketName, folderPrefix)}/`;
    const resp = await fetch(restUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/x-directory',
      },
      body: new Uint8Array(0),
      signal: AbortSignal.timeout(9000),
    });
    if (resp.ok) {
      ensuredFolderKey = markerSig;
      return true;
    }
    return false;
  } catch (err) {
    console.warn('Could not create R2 REST folder marker:', err);
    return false;
  }
}

export async function ensureStorageFolderInitialized(): Promise<{
  localReady: boolean;
  r2FolderCreated: boolean;
  folderKey: string;
}> {
  const { accountId, apiToken, bucketName, folderPrefix } = getR2Env();
  const localFolderDir = path.resolve(MEDIA_DIR, folderPrefix);
  let localReady = false;
  if (localFolderDir.startsWith(MEDIA_DIR + path.sep)) {
    try {
      fs.mkdirSync(localFolderDir, { recursive: true });
      localReady = true;
    } catch (err) {
      console.warn('Could not initialize local media directory:', err);
    }
  }

  let r2FolderCreated = false;
  const r2 = getR2Client();
  if (r2) {
    r2FolderCreated = await ensureR2FolderViaS3(
      r2.client,
      r2.bucketName,
      r2.folderPrefix
    );
  } else if (apiToken) {
    r2FolderCreated = await ensureR2FolderViaRest(
      accountId,
      bucketName,
      folderPrefix,
      apiToken
    );
  }

  return {
    localReady,
    r2FolderCreated,
    folderKey: `${folderPrefix}/`,
  };
}

function resolveLocalMediaPath(
  folderPrefix: string,
  ownerId: string,
  filename: string
): string {
  const safeFolder = sanitizeSegment(folderPrefix) || DEFAULT_R2_FOLDER;
  const safeOwner = sanitizeSegment(ownerId);
  const safeFile = filename.replace(/[^a-zA-Z0-9._-]/g, '');
  if (
    !safeFolder ||
    !safeOwner ||
    !safeFile ||
    !/\.(png|jpg|webp|svg)$/i.test(safeFile)
  ) {
    throw new Error('Invalid media path');
  }
  const ownerDir = path.resolve(MEDIA_DIR, safeFolder, safeOwner);
  const fullPath = path.resolve(ownerDir, safeFile);
  if (!fullPath.startsWith(MEDIA_DIR + path.sep)) {
    throw new Error('Media path outside confined directory');
  }
  return fullPath;
}

export async function uploadCardAsset(
  ownerId: string,
  buffer: Buffer,
  ext: 'png' | 'jpg' | 'webp' | 'svg'
): Promise<{ assetKey: string; assetUrl: string; storage: 'r2' | 'local' }> {
  const safeOwner = sanitizeSegment(ownerId);
  if (!safeOwner) {
    throw new Error('Invalid owner identifier');
  }
  const { accountId, apiToken, bucketName, publicUrl, folderPrefix } = getR2Env();
  const contentType =
    ext === 'jpg'
      ? 'image/jpeg'
      : ext === 'webp'
        ? 'image/webp'
        : ext === 'svg'
          ? 'image/svg+xml; charset=utf-8'
          : 'image/png';
  const fileId = `asset-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const assetKey = `${folderPrefix}/assets_${safeOwner}/${fileId}`;
  const hasHttpsPublicUrl = Boolean(publicUrl && publicUrl.startsWith('https://'));

  const r2 = getR2Client();
  let lastR2Error: unknown = null;
  if (r2) {
    try {
      await ensureR2FolderViaS3(r2.client, r2.bucketName, r2.folderPrefix);
      await r2.client.send(
        new PutObjectCommand({
          Bucket: r2.bucketName,
          Key: assetKey,
          Body: buffer,
          ContentType: contentType,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
        { abortSignal: AbortSignal.timeout(9000) }
      );
      const assetUrl = `/api/assets/${safeOwner}/${fileId}`;
      return { assetKey, assetUrl, storage: 'r2' };
    } catch (err) {
      lastR2Error = err;
      console.warn('R2 S3 asset upload failed:', err);
    }
  }

  if (apiToken) {
    try {
      await ensureR2FolderViaRest(accountId, bucketName, folderPrefix, apiToken);
      const restUrl = buildRestObjectUrl(accountId, bucketName, assetKey);
      const resp = await fetch(restUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': contentType,
        },
        body: new Uint8Array(buffer),
        signal: AbortSignal.timeout(9000),
      });
      if (!resp.ok) {
        throw new Error(`Cloudflare R2 asset upload failed (${resp.status})`);
      }
      const assetUrl = `/api/assets/${safeOwner}/${fileId}`;
      return { assetKey, assetUrl, storage: 'r2' };
    } catch (err) {
      lastR2Error = err;
      console.warn('R2 REST asset upload failed:', err);
    }
  }

  if (lastR2Error && process.env['VERCEL']) {
    throw lastR2Error instanceof Error
      ? lastR2Error
      : new Error('Cloudflare R2 asset upload failed.');
  }

  const targetPath = resolveLocalMediaPath(folderPrefix, `assets_${safeOwner}`, fileId);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, buffer);
  return {
    assetKey,
    assetUrl: `/api/assets/${safeOwner}/${fileId}`,
    storage: 'local',
  };
}

export async function deleteCardAssetObject(assetKey: string): Promise<boolean> {
  const parts = assetKey.split('/');
  if (parts.length !== 3) return false;
  const [prefix, ownerFolder, filename] = parts;
  const folderPrefix = getR2FolderPrefix();
  const safeOwnerFolder = ownerFolder.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeFile = filename.replace(/[^a-zA-Z0-9._-]/g, '');
  if (
    prefix !== folderPrefix ||
    !safeOwnerFolder.startsWith('assets_') ||
    !safeFile ||
    !/\.(png|jpg|webp|svg)$/i.test(safeFile)
  ) {
    return false;
  }

  const cleanKey = `${prefix}/${safeOwnerFolder}/${safeFile}`;
  const { accountId, apiToken, bucketName } = getR2Env();
  const r2 = getR2Client();
  try {
    if (r2) {
      await r2.client.send(new DeleteObjectCommand({ Bucket: r2.bucketName, Key: cleanKey }));
    } else if (apiToken) {
      const response = await fetch(buildRestObjectUrl(accountId, bucketName, cleanKey), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${apiToken}` },
      });
      if (!response.ok) return false;
    } else {
      const localPath = resolveLocalMediaPath(prefix, safeOwnerFolder, safeFile);
      if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
    }
  } catch (err) {
    console.error('Failed to delete background asset:', err);
    return false;
  }

  return true;
}

export async function readCardAsset(
  ownerId: string,
  filename: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const safeOwner = sanitizeSegment(ownerId);
  const safeFile = filename.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeOwner || !safeFile || !/\.(png|jpg|webp|svg)$/i.test(safeFile)) {
    return null;
  }
  const contentType = safeFile.endsWith('.jpg')
    ? 'image/jpeg'
    : safeFile.endsWith('.webp')
      ? 'image/webp'
      : safeFile.endsWith('.svg')
        ? 'image/svg+xml; charset=utf-8'
        : 'image/png';

  const { accountId, apiToken, bucketName, folderPrefix } = getR2Env();
  const key = `${folderPrefix}/assets_${safeOwner}/${safeFile}`;

  const r2 = getR2Client();
  if (r2) {
    try {
      const resp = await r2.client.send(
        new GetObjectCommand({ Bucket: r2.bucketName, Key: key })
      );
      if (resp.Body) {
        const bytes = await resp.Body.transformToByteArray();
        return { buffer: Buffer.from(bytes), contentType };
      }
    } catch {
      // Fallback to REST/local
    }
  }
  if (apiToken) {
    try {
      const resp = await fetch(buildRestObjectUrl(accountId, bucketName, key), {
        headers: { Authorization: `Bearer ${apiToken}` },
      });
      if (resp.ok) {
        return { buffer: Buffer.from(await resp.arrayBuffer()), contentType };
      }
    } catch {
      // Fallback local
    }
  }

  try {
    const targetPath = resolveLocalMediaPath(folderPrefix, `assets_${safeOwner}`, safeFile);
    if (fs.existsSync(targetPath)) {
      return { buffer: fs.readFileSync(targetPath), contentType };
    }
  } catch {
    // Ignore
  }

  return null;
}

export async function uploadCardPng(
  ownerId: string,
  pngBuffer: Buffer
): Promise<{ imageKey: string; imageUrl: string; storage: 'r2' | 'local' }> {
  const safeOwner = sanitizeSegment(ownerId);
  if (!safeOwner) {
    throw new Error('Invalid owner identifier');
  }
  const { accountId, apiToken, bucketName, publicUrl, folderPrefix } = getR2Env();
  const fileId = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.png`;
  const imageKey = `${folderPrefix}/${safeOwner}/${fileId}`;
  const hasHttpsPublicUrl = Boolean(publicUrl && publicUrl.startsWith('https://'));

  // 1. S3-compatible R2 credentials (R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY)
  const r2 = getR2Client();
  if (r2) {
    try {
      await ensureR2FolderViaS3(r2.client, r2.bucketName, r2.folderPrefix);
      await r2.client.send(
        new PutObjectCommand({
          Bucket: r2.bucketName,
          Key: imageKey,
          Body: pngBuffer,
          ContentType: 'image/png',
          CacheControl: 'public, max-age=31536000, immutable',
        }),
        { abortSignal: AbortSignal.timeout(9000) }
      );
      const imageUrl = `/api/media/${safeOwner}/${fileId}`;
      return { imageKey, imageUrl, storage: 'r2' };
    } catch (err) {
      console.warn('R2 S3 card PNG upload failed, falling back to local storage:', err);
    }
  }

  // 2. Cloudflare Bearer API token (R2_API_TOKEN / CLOUDFLARE_API_TOKEN starting with cf...)
  if (apiToken) {
    try {
      await ensureR2FolderViaRest(accountId, bucketName, folderPrefix, apiToken);
      const restUrl = buildRestObjectUrl(accountId, bucketName, imageKey);
      const resp = await fetch(restUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'image/png',
        },
        body: new Uint8Array(pngBuffer),
        signal: AbortSignal.timeout(9000),
      });
      if (resp.ok) {
        const imageUrl = `/api/media/${safeOwner}/${fileId}`;
        return { imageKey, imageUrl, storage: 'r2' };
      }
    } catch (err) {
      console.warn('R2 REST card PNG upload failed, falling back to local storage:', err);
    }
  }

  // 3. Fallback local storage inside .data/media/logtocard/ when R2 is unavailable or fails
  const targetPath = resolveLocalMediaPath(folderPrefix, safeOwner, fileId);
  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, pngBuffer);
  } catch (err) {
    console.error('Local media write failed:', err);
  }
  return {
    imageKey,
    imageUrl: `/api/media/${safeOwner}/${fileId}`,
    storage: 'local',
  };
}

export async function readCardPng(
  ownerId: string,
  filename: string
): Promise<Buffer | null> {
  const safeOwner = sanitizeSegment(ownerId);
  const safeFile = filename.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeOwner || !safeFile || !safeFile.endsWith('.png')) {
    return null;
  }

  const { accountId, apiToken, bucketName, folderPrefix } = getR2Env();
  const candidateKeys = [
    `${folderPrefix}/${safeOwner}/${safeFile}`,
    `cards/${safeOwner}/${safeFile}`,
  ];

  const r2 = getR2Client();
  if (r2) {
    for (const key of candidateKeys) {
      try {
        const resp = await r2.client.send(
          new GetObjectCommand({
            Bucket: r2.bucketName,
            Key: key,
          })
        );
        if (resp.Body) {
          const bytes = await resp.Body.transformToByteArray();
          return Buffer.from(bytes);
        }
      } catch {
        // Try next candidate key or fallback
      }
    }
  } else if (apiToken) {
    for (const key of candidateKeys) {
      try {
        const restUrl = buildRestObjectUrl(accountId, bucketName, key);
        const resp = await fetch(restUrl, {
          headers: { Authorization: `Bearer ${apiToken}` },
        });
        if (resp.ok) {
          const buf = Buffer.from(await resp.arrayBuffer());
          return buf;
        }
      } catch {
        // Try next candidate key
      }
    }
  }

  for (const folder of [folderPrefix, 'cards']) {
    try {
      const targetPath = resolveLocalMediaPath(folder, safeOwner, safeFile);
      if (fs.existsSync(targetPath)) {
        return fs.readFileSync(targetPath);
      }
    } catch {
      // Ignore
    }
  }

  return null;
}

export async function deleteCardPng(imageKey: string): Promise<void> {
  if (!imageKey) return;
  const parts = imageKey.split('/');
  if (parts.length !== 3) return;
  const [prefix, ownerId, filename] = parts;
  const allowedFolder = getR2FolderPrefix();
  if (prefix !== allowedFolder && prefix !== 'cards') return;

  const safeOwner = sanitizeSegment(ownerId);
  const safeFile = filename.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeOwner || !safeFile || !safeFile.endsWith('.png')) return;

  const cleanKey = `${prefix}/${safeOwner}/${safeFile}`;
  const { accountId, apiToken, bucketName } = getR2Env();

  const r2 = getR2Client();
  if (r2) {
    await r2.client.send(
      new DeleteObjectCommand({
        Bucket: r2.bucketName,
        Key: cleanKey,
      })
    );
  } else if (apiToken) {
    const restUrl = buildRestObjectUrl(accountId, bucketName, cleanKey);
    const response = await fetch(restUrl, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${apiToken}` },
    });
    if (!response.ok) {
      throw new Error(`R2 delete request failed with status ${response.status}.`);
    }
  }

  const targetPath = resolveLocalMediaPath(prefix, safeOwner, safeFile);
  if (fs.existsSync(targetPath)) {
    try {
      fs.unlinkSync(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  } else if (!r2 && !apiToken) {
    throw new Error('R2 storage is not configured for remote card-image deletion.');
  }
}

export async function readR2Json<T>(relativeKey: string): Promise<T | null> {
  const cleanRelative = relativeKey.replace(/^\/+/, '').replace(/\.\./g, '');
  if (!cleanRelative) return null;

  const { accountId, apiToken, bucketName, folderPrefix } = getR2Env();
  const key = `${folderPrefix}/${cleanRelative}`;
  const r2 = getR2Client();

  if (r2) {
    try {
      const out = await r2.client.send(
        new GetObjectCommand({ Bucket: r2.bucketName, Key: key }),
        { abortSignal: AbortSignal.timeout(9000) }
      );
      if (!out.Body) return null;
      const text = await out.Body.transformToString();
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }

  if (apiToken && accountId && bucketName) {
    try {
      const restUrl = buildRestObjectUrl(accountId, bucketName, key);
      const resp = await fetch(restUrl, {
        headers: { Authorization: `Bearer ${apiToken}` },
        signal: AbortSignal.timeout(9000),
      });
      if (!resp.ok) return null;
      const text = await resp.text();
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }

  return null;
}

export async function readR2JsonStrict<T>(relativeKey: string): Promise<T | null> {
  const cleanRelative = relativeKey.replace(/^\/+/, '').replace(/\.\./g, '');
  if (!cleanRelative) throw new Error('Invalid R2 JSON object key.');

  const { accountId, apiToken, bucketName, folderPrefix } = getR2Env();
  const key = `${folderPrefix}/${cleanRelative}`;
  const r2 = getR2Client();
  if (r2) {
    try {
      const out = await r2.client.send(
        new GetObjectCommand({ Bucket: r2.bucketName, Key: key }),
        { abortSignal: AbortSignal.timeout(9000) }
      );
      if (!out.Body) throw new Error('R2 returned an empty catalog object.');
      return JSON.parse(await out.Body.transformToString()) as T;
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
      if (status === 404) return null;
      throw err;
    }
  }

  if (apiToken && accountId && bucketName) {
    const response = await fetch(buildRestObjectUrl(accountId, bucketName, key), {
      headers: { Authorization: `Bearer ${apiToken}` },
      signal: AbortSignal.timeout(9000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`R2 catalog read failed (${response.status}).`);
    return JSON.parse(await response.text()) as T;
  }

  throw new Error('Cloudflare R2 is not configured.');
}

export async function writeR2Json(relativeKey: string, data: unknown): Promise<boolean> {
  const cleanRelative = relativeKey.replace(/^\/+/, '').replace(/\.\./g, '');
  if (!cleanRelative) return false;

  const { accountId, apiToken, bucketName, folderPrefix } = getR2Env();
  const key = `${folderPrefix}/${cleanRelative}`;
  const serialized = JSON.stringify(data);
  const r2 = getR2Client();

  if (r2) {
    try {
      await r2.client.send(
        new PutObjectCommand({
          Bucket: r2.bucketName,
          Key: key,
          Body: serialized,
          ContentType: 'application/json',
        }),
        { abortSignal: AbortSignal.timeout(9000) }
      );
      return true;
    } catch (err) {
      console.error('Failed to write JSON to R2:', err);
      return false;
    }
  }

  if (apiToken && accountId && bucketName) {
    try {
      const restUrl = buildRestObjectUrl(accountId, bucketName, key);
      const resp = await fetch(restUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: serialized,
        signal: AbortSignal.timeout(9000),
      });
      return resp.ok;
    } catch (err) {
      console.error('Failed to write JSON to R2 REST API:', err);
      return false;
    }
  }

  return false;
}
