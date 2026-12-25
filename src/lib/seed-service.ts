import { prisma } from './prisma';
import {
  DEFAULT_USER_EMAIL,
  DEFAULT_USER_ID,
  DEFAULT_USER_NAME,
  SEED_CARDS,
  SEED_DECKS,
  SEED_NOTES,
} from './seed-data';
import { stringifyTagsJson } from './wikilinks';
import { rebuildAllNoteLinks } from './notes-service';

export async function ensureDefaultUser(): Promise<void> {
  await prisma.user.upsert({
    where: { id: DEFAULT_USER_ID },
    update: {},
    create: {
      id: DEFAULT_USER_ID,
      email: DEFAULT_USER_EMAIL,
      name: DEFAULT_USER_NAME,
    },
  });
}

// Idempotently populates curated decks, interlinked notes, cards, and 90 days of review logs.
export async function seedDatabase(): Promise<{
  decks: number;
  notes: number;
  cards: number;
  reviews: number;
}> {
  await ensureDefaultUser();
  const now = new Date();

  for (const deck of SEED_DECKS) {
    await prisma.deck.upsert({
      where: { id: deck.id },
      update: {
        title: deck.title,
        description: deck.description,
        color: deck.color,
        deletedAt: null,
      },
      create: {
        id: deck.id,
        userId: DEFAULT_USER_ID,
        title: deck.title,
        description: deck.description,
        color: deck.color,
      },
    });
  }

  for (const note of SEED_NOTES) {
    await prisma.note.upsert({
      where: { id: note.id },
      update: {
        title: note.title,
        content: note.content,
        tags: stringifyTagsJson(note.tags),
        deletedAt: null,
      },
      create: {
        id: note.id,
        userId: DEFAULT_USER_ID,
        deckId: note.deckId,
        title: note.title,
        content: note.content,
        tags: stringifyTagsJson(note.tags),
      },
    });
  }

  await rebuildAllNoteLinks(DEFAULT_USER_ID);

  for (const card of SEED_CARDS) {
    const due = new Date(now.getTime() + card.dueOffsetHours * 3_600_000);
    const lastReview =
      card.reps > 0 ? new Date(now.getTime() - Math.max(1, card.elapsedDays) * 86_400_000) : null;

    await prisma.card.upsert({
      where: { id: card.id },
      update: {},
      create: {
        id: card.id,
        userId: DEFAULT_USER_ID,
        deckId: card.deckId,
        noteId: card.noteId,
        front: card.front,
        back: card.back,
        cardType: card.cardType,
        due,
        stability: card.stability,
        difficulty: card.difficulty,
        elapsedDays: card.elapsedDays,
        scheduledDays: card.scheduledDays,
        reps: card.reps,
        lapses: card.lapses,
        state: card.state,
        lastReview,
      },
    });
  }

  const existingLogs = await prisma.reviewLog.count({
    where: { userId: DEFAULT_USER_ID },
  });

  if (existingLogs === 0) {
    const logsToCreate: Array<{
      id: string;
      cardId: string;
      userId: string;
      rating: number;
      state: number;
      due: Date;
      stability: number;
      difficulty: number;
      elapsedDays: number;
      scheduledDays: number;
      reviewedAt: Date;
      devicePlatform: string;
    }> = [];

    // Deterministic 90-day study history so the consistency matrix reflects realistic cadence.
    const cardIds = SEED_CARDS.map((c) => c.id);
    let idx = 0;
    for (let dayOffset = 89; dayOffset >= 0; dayOffset--) {
      const dayDate = new Date(now.getTime() - dayOffset * 86_400_000);
      dayDate.setHours(9, 30, 0, 0);

      // Keep the most recent 12 days active, with natural cadence earlier.
      const wave = (dayOffset * 17 + 7) % 11;
      const count =
        dayOffset <= 12
          ? dayOffset === 0
            ? 4
            : 3 + (wave % 9)
          : wave < 3
            ? 0
            : wave % 8 === 0
              ? 14
              : 2 + (wave % 7);

      for (let i = 0; i < count; i++) {
        const cardId = cardIds[(idx * 5 + i) % cardIds.length];
        const ratingRoll = (dayOffset * 7 + i * 13) % 10;
        const rating = ratingRoll === 0 ? 1 : ratingRoll <= 2 ? 2 : ratingRoll <= 7 ? 3 : 4;
        const reviewedAt = new Date(dayDate.getTime() + i * 95_000);
        const due = new Date(reviewedAt.getTime() + (rating === 1 ? 600_000 : rating * 3 * 86_400_000));
        logsToCreate.push({
          id: `seed-log-${dayOffset}-${i}`,
          cardId,
          userId: DEFAULT_USER_ID,
          rating,
          state: rating === 1 ? 3 : 2,
          due,
          stability: 4 + (idx % 20),
          difficulty: 3.5 + (i % 4) * 0.6,
          elapsedDays: 2 + (dayOffset % 9),
          scheduledDays: rating === 1 ? 0 : rating * 3,
          reviewedAt,
          devicePlatform: 'web',
        });
        idx++;
      }
    }

    await prisma.reviewLog.createMany({ data: logsToCreate });
  }

  return {
    decks: await prisma.deck.count({ where: { userId: DEFAULT_USER_ID, deletedAt: null } }),
    notes: await prisma.note.count({ where: { userId: DEFAULT_USER_ID, deletedAt: null } }),
    cards: await prisma.card.count({ where: { userId: DEFAULT_USER_ID, deletedAt: null } }),
    reviews: await prisma.reviewLog.count({ where: { userId: DEFAULT_USER_ID } }),
  };
}
