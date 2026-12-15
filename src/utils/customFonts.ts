export interface CustomUploadedFont {
  id: string;
  name: string;
  family: string;
  dataUrl: string;
  createdAtMs: number;
}

const STORAGE_KEY = 'logtocard_custom_fonts';
const loadedFamilies = new Set<string>();

function safeFontFamilyName(rawName: string, id: string): string {
  const base = rawName
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .trim()
    .slice(0, 28);
  return `LTC_${base || 'Custom'}_${id.slice(-4)}`;
}

export function getStoredCustomFonts(): CustomUploadedFont[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomUploadedFont =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.family === 'string' &&
        typeof item.dataUrl === 'string'
    );
  } catch {
    return [];
  }
}

export async function registerCustomFontFace(font: CustomUploadedFont): Promise<void> {
  if (typeof window === 'undefined' || typeof FontFace === 'undefined') return;
  if (loadedFamilies.has(font.family)) return;
  try {
    const face = new FontFace(font.family, `url("${font.dataUrl}")`);
    const loaded = await face.load();
    document.fonts.add(loaded);
    loadedFamilies.add(font.family);
  } catch (err) {
    console.warn(`Could not load custom font ${font.name}:`, err);
  }
}

export async function registerAllStoredCustomFonts(): Promise<CustomUploadedFont[]> {
  const list = getStoredCustomFonts();
  await Promise.all(list.map(registerCustomFontFace));
  return list;
}

export async function uploadCustomFontFile(file: File): Promise<CustomUploadedFont> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!['woff2', 'woff', 'ttf', 'otf'].includes(ext)) {
    throw new Error('Upload a .woff2, .woff, .ttf, or .otf font file.');
  }
  if (file.size > 1.8 * 1024 * 1024) {
    throw new Error('Font file must be 1.8 MB or smaller.');
  }

  const existing = getStoredCustomFonts();
  if (existing.length >= 4) {
    throw new Error('You can keep up to 4 custom uploaded fonts. Delete one to add another.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read font file.'));
    };
    reader.onerror = () => reject(new Error('Could not read font file.'));
    reader.readAsDataURL(file);
  });

  const id = `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const displayName = file.name.replace(/\.[^/.]+$/, '').slice(0, 28) || 'Custom Font';
  const family = safeFontFamilyName(file.name, id);
  const newFont: CustomUploadedFont = {
    id,
    name: displayName,
    family,
    dataUrl,
    createdAtMs: Date.now(),
  };

  await registerCustomFontFace(newFont);

  const next = [...existing, newFont];
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    throw new Error('Browser storage is full. Remove an older font first.');
  }
  return newFont;
}

export function removeCustomFont(id: string): CustomUploadedFont[] {
  const next = getStoredCustomFonts().filter((f) => f.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  return next;
}
