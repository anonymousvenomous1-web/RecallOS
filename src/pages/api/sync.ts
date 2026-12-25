import type { APIRoute } from 'astro';
import { z } from 'zod';
import { errorResponse, jsonResponse, optionsResponse } from '../../lib/cors';
import { prisma } from '../../lib/prisma';
import { DEFAULT_USER_ID } from '../../lib/seed-data';
import { scheduleCardReview } from '../../lib/fsrs';
import { parseTagsJson, stringifyTagsJson } from '../../lib/wikilinks';
import { rebuildAllNoteLinks } from '../../lib/notes-service';

const syncSchema = z.object({
  since: z.string().datetime().optional(),
  reviews: z
    .array(
      z.object({
        cardId: z.string().min(1),
        rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
        reviewedAt: z.string().datetime().optional(),
        devicePlatform: z.string().max(40).optional().default('web'),
      })
    )
    .optional()
    .default([]),
  notes: z
    .array(
      z.object({
        id: z.string().min(1),
        deckId: z.string().min(1),
        title: z.string().min(1).max(160),
        content: z.string().max(100_000),
        tags: z.array(z.string()).optional().default([]),
        updatedAt: z.string().datetime(),
        deletedAt: z.string().datetime().nullable().optional(),
      })
    )
    .optional()
    .default([]),
  cards: z
    .array(
      z.object({
        id: z.string().min(1),
        deckId: z.string().min(1),
        noteId: z.string().nullable().optional(),
        front: z.string().min(1).max(4000),
        back: z.string().min(1).max(8000),
        cardType: z.enum(['basic', 'cloze']).optional().default('basic'),
        updatedAt: z.string().datetime(),
        deletedAt: z.string().datetime().nullable().optional(),
      })
    )
    .optional()
    .default([]),
  decks: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1).max(120),
        description: z.string().max(400).optional().default(''),
        color: z.string().optional().default('#7A1026'),
        updatedAt: z.string().datetime(),
        deletedAt: z.string().datetime().nullable().optional(),
      })
    )
    .optional()
    .default([]),
});

export const OPTIONS: APIRoute = () => optionsResponse();

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = syncSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse('Invalid sync payload', 400, parsed.error.flatten());
    }

    const sinceDate = parsed.data.since ? new Date(parsed.data.since) : null;
    let applied = 0;

    // Last-Write-Wins merge for decks.
    for (const incoming of parsed.data.decks) {
      const existing = await prisma.deck.findUnique({ where: { id: incoming.id } });
      const incomingTime = new Date(incoming.updatedAt);
      if (!existing || incomingTime > existing.updatedAt) {
        await prisma.deck.upsert({
          where: { id: incoming.id },
          update: {
            title: incoming.title,
            description: incoming.description,
            color: incoming.color,
            updatedAt: incomingTime,
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
          },
          create: {
            id: incoming.id,
            userId: DEFAULT_USER_ID,
            title: incoming.title,
            description: incoming.description,
            color: incoming.color,
            updatedAt: incomingTime,
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
          },
        });
        applied++;
      }
    }

    // Last-Write-Wins merge for notes.
    let notesMutated = false;
    for (const incoming of parsed.data.notes) {
      const existing = await prisma.note.findUnique({ where: { id: incoming.id } });
      const incomingTime = new Date(incoming.updatedAt);
      if (!existing || incomingTime > existing.updatedAt) {
        await prisma.note.upsert({
          where: { id: incoming.id },
          update: {
            deckId: incoming.deckId,
            title: incoming.title,
            content: incoming.content,
            tags: stringifyTagsJson(incoming.tags),
            updatedAt: incomingTime,
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
          },
          create: {
            id: incoming.id,
            userId: DEFAULT_USER_ID,
            deckId: incoming.deckId,
            title: incoming.title,
            content: incoming.content,
            tags: stringifyTagsJson(incoming.tags),
            updatedAt: incomingTime,
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
          },
        });
        notesMutated = true;
        applied++;
      }
    }

    if (notesMutated) {
      await rebuildAllNoteLinks(DEFAULT_USER_ID);
    }

    // Last-Write-Wins merge for cards.
    for (const incoming of parsed.data.cards) {
      const existing = await prisma.card.findUnique({ where: { id: incoming.id } });
      const incomingTime = new Date(incoming.updatedAt);
      if (!existing || incomingTime > existing.updatedAt) {
        await prisma.card.upsert({
          where: { id: incoming.id },
          update: {
            deckId: incoming.deckId,
            noteId: incoming.noteId ?? null,
            front: incoming.front,
            back: incoming.back,
            cardType: incoming.cardType,
            updatedAt: incomingTime,
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
          },
          create: {
            id: incoming.id,
            userId: DEFAULT_USER_ID,
            deckId: incoming.deckId,
            noteId: incoming.noteId ?? null,
            front: incoming.front,
            back: incoming.back,
            cardType: incoming.cardType,
            due: new Date(),
            state: 0,
            updatedAt: incomingTime,
            deletedAt: incoming.deletedAt ? new Date(incoming.deletedAt) : null,
          },
        });
        applied++;
      }
    }

    // Replay queued offline reviews in chronological order.
    for (const rev of parsed.data.reviews) {
      const card = await prisma.card.findFirst({
        where: { id: rev.cardId, userId: DEFAULT_USER_ID, deletedAt: null },
      });
      if (!card) continue;
      const reviewedAt = rev.reviewedAt ? new Date(rev.reviewedAt) : new Date();
      if (card.lastReview && Math.abs(card.lastReview.getTime() - reviewedAt.getTime()) < 500) {
        continue;
      }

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
        rev.rating,
        reviewedAt
      );

      await prisma.$transaction([
        prisma.card.update({
          where: { id: card.id },
          data: scheduled.nextCard,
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
            devicePlatform: rev.devicePlatform,
          },
        }),
      ]);
      applied++;
    }

    const updatedWhere = sinceDate
      ? { userId: DEFAULT_USER_ID, updatedAt: { gt: sinceDate } }
      : { userId: DEFAULT_USER_ID };

    const [decks, notes, cards] = await Promise.all([
      prisma.deck.findMany({ where: updatedWhere }),
      prisma.note.findMany({ where: updatedWhere }),
      prisma.card.findMany({ where: updatedWhere }),
    ]);

    return jsonResponse({
      serverTime: new Date().toISOString(),
      applied,
      decks: decks.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
        deletedAt: d.deletedAt ? d.deletedAt.toISOString() : null,
      })),
      notes: notes.map((n) => ({
        ...n,
        tags: parseTagsJson(n.tags),
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
        deletedAt: n.deletedAt ? n.deletedAt.toISOString() : null,
      })),
      cards: cards.map((c) => ({
        ...c,
        due: c.due.toISOString(),
        lastReview: c.lastReview ? c.lastReview.toISOString() : null,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        deletedAt: c.deletedAt ? c.deletedAt.toISOString() : null,
      })),
    });
  } catch (err) {
    console.error('POST /api/sync failed:', err);
    return errorResponse('Sync failed', 500);
  }
};
