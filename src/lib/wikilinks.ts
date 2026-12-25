const WIKILINK_RE = /\[\[([^\[\]]+)\]\]/g;
const QA_LINE_RE = /^(.+?)\s*::\s*(.+)$/;

export function normalizeTitleKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

// Extracts unique target note titles from [[Title]] and [[Title|Alias]] syntax.
export function extractWikilinks(markdown: string): string[] {
  const seen = new Set<string>();
  const results: string[] = [];

  for (const match of markdown.matchAll(WIKILINK_RE)) {
    const raw = match[1] ?? '';
    const target = raw.split('|')[0]?.split('#')[0]?.trim();
    if (!target) continue;
    const key = normalizeTitleKey(target);
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(target);
  }

  return results;
}

export interface ParsedQuickCard {
  front: string;
  back: string;
}

// Parses inline `Question::Answer` lines outside fenced code blocks.
export function extractQuickCards(markdown: string): ParsedQuickCard[] {
  const lines = markdown.split(/\r?\n/);
  const cards: ParsedQuickCard[] = [];
  let inFence = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !trimmed.includes('::')) continue;
    const match = trimmed.match(QA_LINE_RE);
    if (!match) continue;
    const front = match[1]?.replace(/^[-*]\s+/, '').trim();
    const back = match[2]?.trim();
    if (front && back && front.length <= 400 && back.length <= 2000) {
      cards.push({ front, back });
    }
  }

  return cards;
}

export function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').map((t) => t.trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function stringifyTagsJson(tags: string[]): string {
  const clean = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));
  return JSON.stringify(clean);
}
