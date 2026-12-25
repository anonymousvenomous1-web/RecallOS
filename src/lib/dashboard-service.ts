import { prisma } from './prisma';
import { DEFAULT_USER_ID } from './seed-data';
import { seedDatabase } from './seed-service';
import type { DashboardPayload, DeckSummary, HeatmapDay } from './types';

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function getDashboardData(): Promise<DashboardPayload> {
  const existingDecks = await prisma.deck.count({
    where: { userId: DEFAULT_USER_ID, deletedAt: null },
  });
  if (existingDecks === 0) {
    await seedDatabase();
  }

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOf90Days = new Date(startOfToday.getTime() - 89 * 86_400_000);
  const startOf30Days = new Date(startOfToday.getTime() - 29 * 86_400_000);

  const [decks, cards, noteCounts, recentLogs] = await Promise.all([
    prisma.deck.findMany({
      where: { userId: DEFAULT_USER_ID, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.card.findMany({
      where: { userId: DEFAULT_USER_ID, deletedAt: null },
      select: {
        id: true,
        deckId: true,
        state: true,
        stability: true,
        due: true,
      },
    }),
    prisma.note.groupBy({
      by: ['deckId'],
      where: { userId: DEFAULT_USER_ID, deletedAt: null },
      _count: { id: true },
    }),
    prisma.reviewLog.findMany({
      where: {
        userId: DEFAULT_USER_ID,
        reviewedAt: { gte: startOf90Days },
      },
      select: {
        rating: true,
        reviewedAt: true,
      },
    }),
  ]);

  const noteCountByDeck = new Map<string, number>();
  for (const row of noteCounts) {
    noteCountByDeck.set(row.deckId, row._count.id);
  }

  const deckSummaries: DeckSummary[] = decks.map((deck) => {
    const deckCards = cards.filter((c) => c.deckId === deck.id);
    const newCount = deckCards.filter((c) => c.state === 0).length;
    const learningCount = deckCards.filter((c) => c.state === 1 || c.state === 3).length;
    const reviewCount = deckCards.filter((c) => c.state === 2).length;
    const masteredCount = deckCards.filter((c) => c.state === 2 && c.stability >= 21).length;
    const dueCount = deckCards.filter((c) => c.due.getTime() <= now.getTime()).length;

    return {
      id: deck.id,
      userId: deck.userId,
      title: deck.title,
      description: deck.description,
      color: deck.color,
      createdAt: deck.createdAt.toISOString(),
      updatedAt: deck.updatedAt.toISOString(),
      deletedAt: deck.deletedAt ? deck.deletedAt.toISOString() : null,
      counts: {
        total: deckCards.length,
        new: newCount,
        learning: learningCount,
        review: reviewCount,
        mastered: masteredCount,
        due: dueCount,
        notes: noteCountByDeck.get(deck.id) ?? 0,
      },
    };
  });

  const dueTotal = deckSummaries.reduce((acc, d) => acc + d.counts.due, 0);
  const masteredCards = deckSummaries.reduce((acc, d) => acc + d.counts.mastered, 0);
  const totalCards = cards.length;
  const estimatedMinutes = dueTotal === 0 ? 0 : Math.max(1, Math.round(dueTotal * 0.45));

  const dayMap = new Map<string, number>();
  let reviewedToday = 0;
  let last30Total = 0;
  let last30Passed = 0;

  for (const log of recentLogs) {
    const key = toLocalDateKey(log.reviewedAt);
    dayMap.set(key, (dayMap.get(key) ?? 0) + 1);
    if (log.reviewedAt.getTime() >= startOfToday.getTime()) {
      reviewedToday++;
    }
    if (log.reviewedAt.getTime() >= startOf30Days.getTime()) {
      last30Total++;
      if (log.rating >= 2) last30Passed++;
    }
  }

  const heatmap: HeatmapDay[] = [];
  for (let i = 89; i >= 0; i--) {
    const d = new Date(startOfToday.getTime() - i * 86_400_000);
    const key = toLocalDateKey(d);
    heatmap.push({ date: key, count: dayMap.get(key) ?? 0 });
  }

  let streakDays = 0;
  for (let i = heatmap.length - 1; i >= 0; i--) {
    if (heatmap[i].count > 0) {
      streakDays++;
    } else if (i === heatmap.length - 1) {
      // Allow zero reviews so far today if yesterday kept the streak alive.
      continue;
    } else {
      break;
    }
  }

  const retentionRate = last30Total > 0 ? Math.round((last30Passed / last30Total) * 1000) / 10 : null;

  return {
    dueTotal,
    estimatedMinutes,
    retentionRate,
    reviewedToday,
    masteredCards,
    totalCards,
    streakDays,
    decks: deckSummaries,
    heatmap,
    lastSyncedAt: now.toISOString(),
  };
}
