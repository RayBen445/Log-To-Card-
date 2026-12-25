import { CardState } from '../types/card';

export type DraftStatus = 'draft' | 'ready' | 'exported';

export interface QueuedCardDraft {
  id: string;
  label: string;
  campaign: string;
  scheduledFor: string; // YYYY-MM-DD or free short label
  status: DraftStatus;
  card: CardState;
  createdAtMs: number;
}

const STORAGE_KEY = 'logtocard_draft_queue_v1';

export function loadDraftQueue(): QueuedCardDraft[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 100) as QueuedCardDraft[];
  } catch {
    return [];
  }
}

export function saveDraftQueue(items: QueuedCardDraft[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // Ignore storage quota issues
  }
}

export function createDraftId(): string {
  return `drf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""').replace(/\r?\n/g, ' ');
  return `"${safe}"`;
}

export function buildQueueScheduleCsv(items: QueuedCardDraft[]): string {
  const header = ['Filename', 'Label', 'Campaign', 'Scheduled Date', 'Status', 'Theme', 'Ratio', 'Quote'].join(',');
  const rows = items.map((item, idx) => {
    const slug = (item.label || item.campaign || `card-${idx + 1}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || `card-${idx + 1}`;
    const filename = `${String(idx + 1).padStart(2, '0')}-${slug}.png`;
    return [
      sanitizeCsvCell(filename),
      sanitizeCsvCell(item.label),
      sanitizeCsvCell(item.campaign || 'General'),
      sanitizeCsvCell(item.scheduledFor || 'Unscheduled'),
      sanitizeCsvCell(item.status),
      sanitizeCsvCell(item.card.theme),
      sanitizeCsvCell(item.card.aspectRatio),
      sanitizeCsvCell(item.card.quote.slice(0, 180)),
    ].join(',');
  });
  return [header, ...rows].join('\n');
}
