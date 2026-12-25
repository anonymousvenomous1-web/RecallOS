import type { APIRoute } from 'astro';
import { errorResponse, jsonResponse, optionsResponse } from '../../lib/cors';
import { prisma } from '../../lib/prisma';
import { DEFAULT_USER_ID } from '../../lib/seed-data';
import { seedDatabase } from '../../lib/seed-service';
import { parseTagsJson } from '../../lib/wikilinks';

export const OPTIONS: APIRoute = () => optionsResponse();

function makeExcerpt(content: string): string {
  const plain = content
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^#+\s+.+$/gm, '')
    .replace(/\[\[([^|\]]+)\|?([^\]]*)\]\]/g, (_, target: string, alias: string) => alias || target)
    .replace(/\$\$[\s\S]*?\$\$/g, '')
    .replace(/[`*_>$]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 180 ? `${plain.slice(0, 177)}...` : plain;
}

export const GET: APIRoute = async () => {
  try {
    const count = await prisma.note.count({ where: { userId: DEFAULT_USER_ID, deletedAt: null } });
    if (count === 0) {
      await seedDatabase();
    }

    const now = Date.now();
    const [notes, links] = await Promise.all([
      prisma.note.findMany({
        where: { userId: DEFAULT_USER_ID, deletedAt: null },
        include: {
          deck: { select: { title: true } },
          cards: {
            where: { deletedAt: null },
            select: { state: true, stability: true, due: true },
          },
        },
      }),
      prisma.noteLink.findMany({
        where: {
          sourceNote: { userId: DEFAULT_USER_ID, deletedAt: null },
          targetNote: { userId: DEFAULT_USER_ID, deletedAt: null },
        },
        select: { sourceNoteId: true, targetNoteId: true },
      }),
    ]);

    const noteIds = new Set(notes.map((n) => n.id));
    const edges = links
      .filter((l) => noteIds.has(l.sourceNoteId) && noteIds.has(l.targetNoteId))
      .map((l) => ({ source: l.sourceNoteId, target: l.targetNoteId }));

    const degree = new Map<string, number>();
    for (const edge of edges) {
      degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
      degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
    }

    const nodes = notes.map((note) => {
      const cardCount = note.cards.length;
      const masteredCount = note.cards.filter((c) => c.state === 2 && c.stability >= 21).length;
      const dueCount = note.cards.filter((c) => c.due.getTime() <= now).length;
      return {
        id: note.id,
        title: note.title,
        deckId: note.deckId,
        deckTitle: note.deck.title,
        excerpt: makeExcerpt(note.content),
        tags: parseTagsJson(note.tags),
        cardCount,
        masteredCount,
        dueCount,
        masteryRatio: cardCount > 0 ? masteredCount / cardCount : 0,
        linkDegree: degree.get(note.id) ?? 0,
      };
    });

    return jsonResponse({ nodes, edges });
  } catch (err) {
    console.error('GET /api/graph failed:', err);
    return errorResponse('Failed to load graph data', 500);
  }
};
