import type { APIRoute } from 'astro';
import { z } from 'zod';
import { errorResponse, jsonResponse, optionsResponse } from '../../../lib/cors';
import { prisma } from '../../../lib/prisma';
import { DEFAULT_USER_ID } from '../../../lib/seed-data';
import { ensureDefaultUser } from '../../../lib/seed-service';

const createCardSchema = z.object({
  deckId: z.string().min(1),
  noteId: z.string().min(1).nullable().optional(),
  front: z.string().trim().min(1).max(4000),
  back: z.string().trim().min(1).max(8000),
  cardType: z.enum(['basic', 'cloze']).optional().default('basic'),
});

export const OPTIONS: APIRoute = () => optionsResponse();

export const GET: APIRoute = async ({ url }) => {
  try {
    const deckId = url.searchParams.get('deckId');
    const noteId = url.searchParams.get('noteId');
    const q = (url.searchParams.get('q') ?? '').trim();

    const cards = await prisma.card.findMany({
      where: {
        userId: DEFAULT_USER_ID,
        deletedAt: null,
        ...(deckId && deckId !== 'all' ? { deckId } : {}),
        ...(noteId ? { noteId } : {}),
        ...(q
          ? {
              OR: [{ front: { contains: q } }, { back: { contains: q } }],
            }
          : {}),
      },
      include: {
        deck: { select: { title: true } },
        note: { select: { title: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return jsonResponse({
      cards: cards.map((c) => ({
        id: c.id,
        userId: c.userId,
        deckId: c.deckId,
        noteId: c.noteId,
        deckTitle: c.deck.title,
        noteTitle: c.note?.title ?? null,
        front: c.front,
        back: c.back,
        cardType: c.cardType,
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
      })),
    });
  } catch (err) {
    console.error('GET /api/cards failed:', err);
    return errorResponse('Failed to load cards', 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = createCardSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse('Invalid card payload', 400, parsed.error.flatten());
    }

    await ensureDefaultUser();
    const deck = await prisma.deck.findFirst({
      where: { id: parsed.data.deckId, userId: DEFAULT_USER_ID, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!deck) return errorResponse('Target deck not found', 404);

    const card = await prisma.card.create({
      data: {
        userId: DEFAULT_USER_ID,
        deckId: parsed.data.deckId,
        noteId: parsed.data.noteId ?? null,
        front: parsed.data.front,
        back: parsed.data.back,
        cardType: parsed.data.cardType,
        due: new Date(),
        state: 0,
      },
      include: { note: { select: { title: true } } },
    });

    return jsonResponse(
      {
        card: {
          ...card,
          deckTitle: deck.title,
          noteTitle: card.note?.title ?? null,
          due: card.due.toISOString(),
          lastReview: null,
          createdAt: card.createdAt.toISOString(),
          updatedAt: card.updatedAt.toISOString(),
          deletedAt: null,
        },
      },
      201
    );
  } catch (err) {
    console.error('POST /api/cards failed:', err);
    return errorResponse('Failed to create card', 500);
  }
};
