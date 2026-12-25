import type { APIRoute } from 'astro';
import { z } from 'zod';
import { errorResponse, jsonResponse, optionsResponse } from '../../lib/cors';
import { prisma } from '../../lib/prisma';
import { DEFAULT_USER_ID } from '../../lib/seed-data';
import { scheduleCardReview } from '../../lib/fsrs';

const reviewSchema = z.object({
  cardId: z.string().min(1),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  reviewedAt: z.string().datetime().optional(),
  devicePlatform: z.string().max(40).optional().default('web'),
});

export const OPTIONS: APIRoute = () => optionsResponse();

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse('Invalid review payload', 400, parsed.error.flatten());
    }

    const card = await prisma.card.findFirst({
      where: { id: parsed.data.cardId, userId: DEFAULT_USER_ID, deletedAt: null },
    });
    if (!card) return errorResponse('Card not found', 404);

    const now = parsed.data.reviewedAt ? new Date(parsed.data.reviewedAt) : new Date();
    const scheduled = scheduleCardReview(
      {
        due: card.due.toISOString(),
        stability: card.stability,
        difficulty: card.difficulty,
        scheduledDays: card.scheduledDays,
        reps: card.reps,
        lapses: card.lapses,
        state: card.state,
        lastReview: card.lastReview ? card.lastReview.toISOString() : null,
      },
      parsed.data.rating,
      now
    );

    const [updatedCard, reviewLog] = await prisma.$transaction([
      prisma.card.update({
        where: { id: card.id },
        data: {
          due: scheduled.nextCard.due,
          stability: scheduled.nextCard.stability,
          difficulty: scheduled.nextCard.difficulty,
          elapsedDays: scheduled.nextCard.elapsedDays,
          scheduledDays: scheduled.nextCard.scheduledDays,
          reps: scheduled.nextCard.reps,
          lapses: scheduled.nextCard.lapses,
          state: scheduled.nextCard.state,
          lastReview: scheduled.nextCard.lastReview,
        },
      }),
      prisma.reviewLog.create({
        data: {
          cardId: card.id,
          userId: DEFAULT_USER_ID,
          rating: scheduled.log.rating,
          state: scheduled.log.state,
          due: scheduled.log.due,
          stability: scheduled.log.stability,
          difficulty: scheduled.log.difficulty,
          elapsedDays: scheduled.log.elapsedDays,
          scheduledDays: scheduled.log.scheduledDays,
          reviewedAt: scheduled.log.reviewedAt,
          devicePlatform: parsed.data.devicePlatform,
        },
      }),
    ]);

    return jsonResponse({
      intervalLabel: scheduled.intervalLabel,
      card: {
        ...updatedCard,
        due: updatedCard.due.toISOString(),
        lastReview: updatedCard.lastReview ? updatedCard.lastReview.toISOString() : null,
        createdAt: updatedCard.createdAt.toISOString(),
        updatedAt: updatedCard.updatedAt.toISOString(),
        deletedAt: null,
      },
      reviewLog: {
        ...reviewLog,
        due: reviewLog.due.toISOString(),
        reviewedAt: reviewLog.reviewedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('POST /api/review failed:', err);
    return errorResponse('Failed to save review', 500);
  }
};
