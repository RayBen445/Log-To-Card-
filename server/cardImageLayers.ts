import { sanitizeSegment } from './r2Storage.ts';

export function isOwnedCardImageLayer(
  imageUrl: unknown,
  assetKey: unknown,
  ownerId: string,
  folderPrefix: string
): boolean {
  const owner = sanitizeSegment(ownerId);
  if (!owner || typeof imageUrl !== 'string' || typeof assetKey !== 'string') return false;
  const match = new RegExp(
    `^/api/assets/${owner}/(asset-[0-9]+-[a-f0-9]{12}\\.(?:png|jpg|webp|svg))$`,
    'i'
  ).exec(imageUrl);
  if (!match?.[1]) return false;
  return assetKey === `${folderPrefix}/assets_${owner}/${match[1]}`;
}
