export const UNCATEGORIZED_BACKGROUND_CATEGORY = 'Uncategorized';
export const MAX_BACKGROUND_CATEGORY_LENGTH = 40;

export function parseBackgroundCategory(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const category = value.trim().replace(/\s+/g, ' ');
  if (!category) return UNCATEGORIZED_BACKGROUND_CATEGORY;
  if (
    category.length > MAX_BACKGROUND_CATEGORY_LENGTH ||
    /[\u0000-\u001f\u007f]/.test(category)
  ) {
    return null;
  }
  return category;
}

export function normalizeBackgroundCategory(value: unknown): string {
  return parseBackgroundCategory(value) ?? UNCATEGORIZED_BACKGROUND_CATEGORY;
}
