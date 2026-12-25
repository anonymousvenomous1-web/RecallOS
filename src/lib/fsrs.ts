import { fsrs, generatorParameters, Rating, State, type Card as FsrsCard, type Grade } from 'ts-fsrs';
import type { CardRecord, ReviewSchedulePreview } from './types';

const scheduler = fsrs(
  generatorParameters({
    request_retention: 0.9,
    enable_fuzz: true,
    enable_short_term: true,
  })
);

export const RATING_LABELS: Record<1 | 2 | 3 | 4, 'Again' | 'Hard' | 'Good' | 'Easy'> = {
  1: 'Again',
  2: 'Hard',
  3: 'Good',
  4: 'Easy',
};

export function toFsrsCard(card: Pick<
  CardRecord,
  'due' | 'stability' | 'difficulty' | 'scheduledDays' | 'reps' | 'lapses' | 'state' | 'lastReview'
>): FsrsCard {
  const dueDate = new Date(card.due);
  const lastReviewDate = card.lastReview ? new Date(card.lastReview) : undefined;
  return {
    due: Number.isNaN(dueDate.getTime()) ? new Date() : dueDate,
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduledDays,
    learning_steps: 0,
    reps: card.reps,
    lapses: card.lapses,
    state: (card.state in State ? card.state : State.New) as State,
    ...(lastReviewDate && !Number.isNaN(lastReviewDate.getTime())
      ? { last_review: lastReviewDate }
      : {}),
  };
}

export function formatInterval(from: Date, to: Date): string {
  const diffMs = Math.max(0, to.getTime() - from.getTime());
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(diffMs / 3_600_000);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(diffMs / 86_400_000);
  if (days < 30) return `${days}d`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo`;
  const years = Math.round((days / 365) * 10) / 10;
  return `${years}y`;
}

export function previewCardRatings(
  card: Pick<
    CardRecord,
    'due' | 'stability' | 'difficulty' | 'scheduledDays' | 'reps' | 'lapses' | 'state' | 'lastReview'
  >,
  now = new Date()
): ReviewSchedulePreview[] {
  const fsrsCard = toFsrsCard(card);
  const outcomes = scheduler.repeat(fsrsCard, now);
  const grades: Array<{ rating: 1 | 2 | 3 | 4; grade: Grade }> = [
    { rating: 1, grade: Rating.Again },
    { rating: 2, grade: Rating.Hard },
    { rating: 3, grade: Rating.Good },
    { rating: 4, grade: Rating.Easy },
  ];

  return grades.map(({ rating, grade }) => {
    const item = outcomes[grade];
    return {
      rating,
      label: RATING_LABELS[rating],
      due: item.card.due.toISOString(),
      intervalLabel: formatInterval(now, item.card.due),
      scheduledDays: item.card.scheduled_days,
    };
  });
}

export function scheduleCardReview(
  card: Pick<
    CardRecord,
    'due' | 'stability' | 'difficulty' | 'scheduledDays' | 'reps' | 'lapses' | 'state' | 'lastReview'
  >,
  rating: 1 | 2 | 3 | 4,
  now = new Date()
) {
  const fsrsCard = toFsrsCard(card);
  const grade = rating as Grade;
  const elapsedDays = fsrsCard.last_review
    ? Math.max(0, Math.floor((now.getTime() - fsrsCard.last_review.getTime()) / 86_400_000))
    : 0;
  const result = scheduler.next(fsrsCard, now, grade);
  return {
    nextCard: {
      due: result.card.due,
      stability: result.card.stability,
      difficulty: result.card.difficulty,
      elapsedDays,
      scheduledDays: result.card.scheduled_days,
      reps: result.card.reps,
      lapses: result.card.lapses,
      state: result.card.state,
      lastReview: now,
    },
    log: {
      rating,
      state: result.log.state,
      due: result.log.due,
      stability: result.log.stability,
      difficulty: result.log.difficulty,
      elapsedDays,
      scheduledDays: result.log.scheduled_days,
      reviewedAt: now,
    },
    intervalLabel: formatInterval(now, result.card.due),
  };
}

export function computeRetrievability(
  card: Pick<CardRecord, 'due' | 'stability' | 'difficulty' | 'scheduledDays' | 'reps' | 'lapses' | 'state' | 'lastReview'>,
  now = new Date()
): number {
  if (card.state === State.New || card.stability <= 0) return 0;
  return scheduler.retrievability(toFsrsCard(card), now);
}
