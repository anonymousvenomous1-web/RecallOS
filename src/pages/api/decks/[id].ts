import type { APIRoute } from 'astro';
import { z } from 'zod';
import { errorResponse, jsonResponse, optionsResponse } from '../../../lib/cors';
import { prisma } from '../../../lib/prisma';
import { DEFAULT_USER_ID } from '../../../lib/seed-data';
import { parseTagsJson } from '../../../lib/wikilinks';

const updateDeckSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(400).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const OPTIONS: APIRoute = () => optionsResponse();

export const GET: APIRoute = async ({ params }) => {
  try {
    const id = params.id;
    if (!id) return errorResponse('Deck ID is required', 400);

    const deck = await prisma.deck.findFirst({
      where: { id, userId: DEFAULT_USER_ID, deletedAt: null },
      include: {
        notes: {
          where: { deletedAt: null },
          orderBy: { updatedAt: 'desc' },
        },
        cards: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!deck) return errorResponse('Deck not found', 404);

    const now = Date.now();
    return jsonResponse({
      deck: {
        id: deck.id,
        userId: deck.userId,
        title: deck.title,
        description: deck.description,
        color: deck.color,
        createdAt: deck.createdAt.toISOString(),
        updatedAt: deck.updatedAt.toISOString(),
        deletedAt: null,
        counts: {
          total: deck.cards.length,
          new: deck.cards.filter((c) => c.state === 0).length,
          learning: deck.cards.filter((c) => c.state === 1 || c.state === 3).length,
          review: deck.cards.filter((c) => c.state === 2).length,
          mastered: deck.cards.filter((c) => c.state === 2 && c.stability >= 21).length,
          due: deck.cards.filter((c) => c.due.getTime() <= now).length,
          notes: deck.notes.length,
        },
      },
      notes: deck.notes.map((n) => ({
        ...n,
        tags: parseTagsJson(n.tags),
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
        deletedAt: null,
      })),
      cards: deck.cards.map((c) => ({
        ...c,
        due: c.due.toISOString(),
        lastReview: c.lastReview ? c.lastReview.toISOString() : null,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        deletedAt: null,
      })),
    });
  } catch (err) {
    console.error('GET /api/decks/[id] failed:', err);
    return errorResponse('Failed to load deck', 500);
  }
};

export const PATCH: APIRoute = async ({ params, request }) => {
  try {
    const id = params.id;
    if (!id) return errorResponse('Deck ID is required', 400);

    const body = await request.json();
    const parsed = updateDeckSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse('Invalid deck update payload', 400, parsed.error.flatten());
    }

    const existing = await prisma.deck.findFirst({
      where: { id, userId: DEFAULT_USER_ID, deletedAt: null },
    });
    if (!existing) return errorResponse('Deck not found', 404);

    const deck = await prisma.deck.update({
      where: { id },
      data: parsed.data,
    });

    return jsonResponse({
      deck: {
        ...deck,
        createdAt: deck.createdAt.toISOString(),
        updatedAt: deck.updatedAt.toISOString(),
        deletedAt: deck.deletedAt ? deck.deletedAt.toISOString() : null,
      },
    });
  } catch (err) {
    console.error('PATCH /api/decks/[id] failed:', err);
    return errorResponse('Failed to update deck', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const id = params.id;
    if (!id) return errorResponse('Deck ID is required', 400);

    const now = new Date();
    const existing = await prisma.deck.findFirst({
      where: { id, userId: DEFAULT_USER_ID, deletedAt: null },
    });
    if (!existing) return errorResponse('Deck not found', 404);

    await prisma.$transaction([
      prisma.deck.update({ where: { id }, data: { deletedAt: now } }),
      prisma.note.updateMany({ where: { deckId: id, deletedAt: null }, data: { deletedAt: now } }),
      prisma.card.updateMany({ where: { deckId: id, deletedAt: null }, data: { deletedAt: now } }),
    ]);

    return jsonResponse({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/decks/[id] failed:', err);
    return errorResponse('Failed to delete deck', 500);
  }
};
