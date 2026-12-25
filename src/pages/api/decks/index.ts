import type { APIRoute } from 'astro';
import { z } from 'zod';
import { errorResponse, jsonResponse, optionsResponse } from '../../../lib/cors';
import { prisma } from '../../../lib/prisma';
import { DEFAULT_USER_ID } from '../../../lib/seed-data';
import { ensureDefaultUser } from '../../../lib/seed-service';
import { getDashboardData } from '../../../lib/dashboard-service';

const createDeckSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(400).optional().default(''),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#7A1026'),
});

export const OPTIONS: APIRoute = () => optionsResponse();

export const GET: APIRoute = async () => {
  try {
    const dashboard = await getDashboardData();
    return jsonResponse({ decks: dashboard.decks });
  } catch (err) {
    console.error('GET /api/decks failed:', err);
    return errorResponse('Failed to load decks', 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = createDeckSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse('Invalid deck payload', 400, parsed.error.flatten());
    }

    await ensureDefaultUser();
    const deck = await prisma.deck.create({
      data: {
        userId: DEFAULT_USER_ID,
        title: parsed.data.title,
        description: parsed.data.description,
        color: parsed.data.color,
      },
    });

    return jsonResponse(
      {
        deck: {
          ...deck,
          createdAt: deck.createdAt.toISOString(),
          updatedAt: deck.updatedAt.toISOString(),
          deletedAt: null,
          counts: { total: 0, new: 0, learning: 0, review: 0, mastered: 0, due: 0, notes: 0 },
        },
      },
      201
    );
  } catch (err) {
    console.error('POST /api/decks failed:', err);
    return errorResponse('Failed to create deck', 500);
  }
};
