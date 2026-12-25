/**
 * Splits a thread, blog post, or announcement into 3–10 clean carousel slides.
 */
export function splitTextIntoCarouselSlides(rawText: string, maxSlides = 10): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  // 1. Prefer blank-line paragraph breaks if there are multiple paragraphs
  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length >= 2) {
    return paragraphs.slice(0, maxSlides);
  }

  // 2. Check numbered lines (e.g. "1/ ...", "1. ...", "2) ...")
  const lines = cleaned
    .split('\n')
    .map((line) => line.replace(/^\s*(?:\d+[./)]\s*|[•\-*]\s+)/, '').trim())
    .filter(Boolean);
  if (lines.length >= 2) {
    return lines.slice(0, maxSlides);
  }

  // 3. Fallback: pack sentences cleanly up to ~160 characters per slide
  const sentences = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [cleaned];
  const slides: string[] = [];
  let buffer = '';
  for (const rawSentence of sentences) {
    const s = rawSentence.trim();
    if (!s) continue;
    if (!buffer) {
      buffer = s;
    } else if (buffer.length + 1 + s.length <= 165) {
      buffer = `${buffer} ${s}`;
    } else {
      slides.push(buffer);
      buffer = s;
      if (slides.length >= maxSlides - 1) break;
    }
  }
  if (buffer && slides.length < maxSlides) {
    slides.push(buffer);
  }

  return slides.slice(0, maxSlides);
}
