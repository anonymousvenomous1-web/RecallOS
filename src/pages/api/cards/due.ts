import type { APIRoute } from 'astro';
import { errorResponse, jsonResponse, optionsResponse } from '../../../lib/cors';
import { prisma } from '../../../lib/prisma';
import { DEFAULT_USER_ID } from '../../../lib/seed-data';
import { previewCardRatings } from '../../../lib/fsrs';

export const OPTIONS: APIRoute = () => optionsResponse();

export const GET: APIRoute = async ({ url }) => {
  try {
    const deckId = url.searchParams.get('deckId');
    const noteId = url.searchParams.get('noteId');
    const includeAll = url.searchParams.get('all') === 'true';
    const now = new Date();

    const cards = await prisma.card.findMany({
      where: {
        userId: DEFAULT_USER_ID,
        deletedAt: null,
        ...(deckId && deckId !== 'all' ? { deckId } : {}),
        ...(noteId ? { noteId } : {}),
        ...(includeAll ? {} : { due: { lte: now } }),
      },
      include: {
        deck: { select: { title: true } },
        note: { select: { title: true } },
      },
      orderBy: [{ state: 'asc' }, { due: 'asc' }],
    });

    const deckMeta =
      deckId && deckId !== 'all'
        ? await prisma.deck.findFirst({
            where: { id: deckId, userId: DEFAULT_USER_ID, deletedAt: null },
            select: { id: true, title: true, description: true },
          })
        : null;

    return jsonResponse({
      deck: deckMeta ?? { id: 'all', title: 'All Due Cards', description: 'Combined queue across decks.' },
      cards: cards.map((c) => {
        const serialized = {
          id: c.id,
          userId: c.userId,
          deckId: c.deckId,
          noteId: c.noteId,
          deckTitle: c.deck.title,
          noteTitle: c.note?.title ?? null,
          front: c.front,
          back: c.back,
          cardType: c.cardType as 'basic' | 'cloze',
          due: c.due.toISOString(),
          stability: c.stability,
          difficulty: c.difficulty,
          elapsedDays: c.elapsedDays,
          scheduledDays: c.scheduledDays,
          reps: c.reps,
          lapses: c.lapses,
          state: c.state,
          lastReview: c.lastReview ? c.lastReview.toISOString() : null,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
          deletedAt: null,
        };
        return {
          ...serialized,
          previews: previewCardRatings(serialized, now),
        };
      }),
    });
  } catch (err) {
    console.error('GET /api/cards/due failed:', err);
    return errorResponse('Failed to load due cards', 500);
  }
};
