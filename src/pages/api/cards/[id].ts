import type { APIRoute } from 'astro';
import { z } from 'zod';
import { errorResponse, jsonResponse, optionsResponse } from '../../../lib/cors';
import { prisma } from '../../../lib/prisma';
import { DEFAULT_USER_ID } from '../../../lib/seed-data';

const updateCardSchema = z.object({
  deckId: z.string().min(1).optional(),
  noteId: z.string().min(1).nullable().optional(),
  front: z.string().trim().min(1).max(4000).optional(),
  back: z.string().trim().min(1).max(8000).optional(),
  cardType: z.enum(['basic', 'cloze']).optional(),
});

export const OPTIONS: APIRoute = () => optionsResponse();

export const PATCH: APIRoute = async ({ params, request }) => {
  try {
    const id = params.id;
    if (!id) return errorResponse('Card ID is required', 400);

    const body = await request.json();
    const parsed = updateCardSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse('Invalid card update payload', 400, parsed.error.flatten());
    }

    const existing = await prisma.card.findFirst({
      where: { id, userId: DEFAULT_USER_ID, deletedAt: null },
    });
    if (!existing) return errorResponse('Card not found', 404);

    const updated = await prisma.card.update({
      where: { id },
      data: parsed.data,
      include: {
        deck: { select: { title: true } },
        note: { select: { title: true } },
      },
    });

    return jsonResponse({
      card: {
        ...updated,
        deckTitle: updated.deck.title,
        noteTitle: updated.note?.title ?? null,
        due: updated.due.toISOString(),
        lastReview: updated.lastReview ? updated.lastReview.toISOString() : null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
        deletedAt: null,
      },
    });
  } catch (err) {
    console.error('PATCH /api/cards/[id] failed:', err);
    return errorResponse('Failed to update card', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const id = params.id;
    if (!id) return errorResponse('Card ID is required', 400);

    const existing = await prisma.card.findFirst({
      where: { id, userId: DEFAULT_USER_ID, deletedAt: null },
    });
    if (!existing) return errorResponse('Card not found', 404);

    await prisma.card.update({ where: { id }, data: { deletedAt: new Date() } });
    return jsonResponse({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/cards/[id] failed:', err);
    return errorResponse('Failed to delete card', 500);
  }
};
