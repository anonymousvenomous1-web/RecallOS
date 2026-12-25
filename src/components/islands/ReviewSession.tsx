import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, RotateCcw, Check } from 'lucide-react';
import type { CardRecord, ReviewSchedulePreview } from '../../lib/types';
import { previewCardRatings, scheduleCardReview } from '../../lib/fsrs';
import { renderRichMarkdown } from '../../lib/markdown';
import {
  cacheCards,
  enqueueMutation,
  getCachedDueCards,
  updateCachedCard,
} from '../../lib/idb';

interface StudyCard extends CardRecord {
  previews?: ReviewSchedulePreview[];
}

interface ReviewSessionProps {
  deckId: string;
}

interface UndoEntry {
  card: StudyCard;
  rating: 1 | 2 | 3 | 4;
}

export function ReviewSession({ deckId }: ReviewSessionProps) {
  const [queue, setQueue] = useState<StudyCard[]>([]);
  const [deckTitle, setDeckTitle] = useState('Study Queue');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [passedCount, setPassedCount] = useState(0);
  const [initialCount, setInitialCount] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [feedbackNote, setFeedbackNote] = useState<string | null>(null);
  const [practiceAllMode, setPracticeAllMode] = useState(false);

  const loadQueue = useCallback(
    async (includeAll = false) => {
      setLoading(true);
      setError(null);
      setIsFlipped(false);
      setPracticeAllMode(includeAll);

      const url = new URL('/api/cards/due', window.location.origin);
      url.searchParams.set('deckId', deckId);
      if (includeAll) url.searchParams.set('all', 'true');
      const params = new URLSearchParams(window.location.search);
      const noteFilter = params.get('noteId');
      if (noteFilter) url.searchParams.set('noteId', noteFilter);

      try {
        const res = await fetch(url.toString());
        if (!res.ok) throw new Error(`Failed to fetch cards (${res.status})`);
        const payload = await res.json();
        const cards: StudyCard[] = payload.cards ?? [];
        setDeckTitle(payload.deck?.title ?? 'Study Queue');
        setQueue(cards);
        setInitialCount(cards.length);
        setReviewedCount(0);
        setPassedCount(0);
        setUndoStack([]);
        cacheCards(cards).catch(() => {});
      } catch (err) {
        const cached = await getCachedDueCards(deckId);
        if (cached.length > 0) {
          setQueue(cached);
          setInitialCount(cached.length);
          setDeckTitle(cached[0].deckTitle ?? 'Offline Queue');
          setFeedbackNote('Offline mode active. Reviews are queued locally.');
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load review queue.');
        }
      } finally {
        setLoading(false);
      }
    },
    [deckId]
  );

  useEffect(() => {
    loadQueue(false);
  }, [loadQueue]);

  const currentCard = queue[0] ?? null;

  const previews = useMemo<ReviewSchedulePreview[]>(() => {
    if (!currentCard) return [];
    if (currentCard.previews?.length === 4) return currentCard.previews;
    return previewCardRatings(currentCard);
  }, [currentCard]);

  const frontHtml = useMemo(
    () => (currentCard ? renderRichMarkdown(currentCard.front, { enableWikilinks: false }) : ''),
    [currentCard]
  );

  const backHtml = useMemo(
    () => (currentCard ? renderRichMarkdown(currentCard.back, { enableWikilinks: false }) : ''),
    [currentCard]
  );

  const handleRate = useCallback(
    async (rating: 1 | 2 | 3 | 4) => {
      if (!currentCard) return;

      const reviewedAt = new Date().toISOString();
      const scheduled = scheduleCardReview(currentCard, rating, new Date(reviewedAt));
      const optimisticCard: StudyCard = {
        ...currentCard,
        due: scheduled.nextCard.due.toISOString(),
        stability: scheduled.nextCard.stability,
        difficulty: scheduled.nextCard.difficulty,
        elapsedDays: scheduled.nextCard.elapsedDays,
        scheduledDays: scheduled.nextCard.scheduledDays,
        reps: scheduled.nextCard.reps,
        lapses: scheduled.nextCard.lapses,
        state: scheduled.nextCard.state,
        lastReview: reviewedAt,
        updatedAt: reviewedAt,
      };

      // Optimistic queue update for zero-latency flow.
      setUndoStack((prev) => [{ card: currentCard, rating }, ...prev.slice(0, 19)]);
      setIsFlipped(false);
      setReviewedCount((prev) => prev + 1);
      if (rating >= 2) setPassedCount((prev) => prev + 1);
      setQueue((prev) => {
        const rest = prev.slice(1);
        // Re-insert "Again" cards briefly later in the session so recall gets reinforced.
        if (rating === 1) {
          const reinsert = { ...optimisticCard, previews: previewCardRatings(optimisticCard) };
          const pos = Math.min(2, rest.length);
          return [...rest.slice(0, pos), reinsert, ...rest.slice(pos)];
        }
        return rest;
      });
      setFeedbackNote(
        `Scheduled ${rating === 1 ? 'Again' : rating === 2 ? 'Hard' : rating === 3 ? 'Good' : 'Easy'} · ${scheduled.intervalLabel}`
      );

      updateCachedCard(optimisticCard).catch(() => {});

      try {
        if (!navigator.onLine) {
          throw new Error('offline');
        }
        const res = await fetch('/api/review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cardId: currentCard.id,
            rating,
            reviewedAt,
            devicePlatform: 'web',
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.card) {
          updateCachedCard({ ...currentCard, ...data.card }).catch(() => {});
        }
      } catch {
        await enqueueMutation({
          entity: 'review',
          action: 'review',
          payload: {
            cardId: currentCard.id,
            rating,
            reviewedAt,
            devicePlatform: 'web',
          },
        });
        setFeedbackNote('Saved locally. Will sync when back online.');
      }
    },
    [currentCard]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const [last, ...rest] = prev;
      setQueue((q) => {
        const filtered = last.rating === 1 ? q.filter((c, i) => !(c.id === last.card.id && i > 0)) : q;
        return [last.card, ...filtered];
      });
      setIsFlipped(true);
      setReviewedCount((c) => Math.max(0, c - 1));
      if (last.rating >= 2) setPassedCount((c) => Math.max(0, c - 1));
      setFeedbackNote('Restored previous card.');
      return rest;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.code === 'Space' && currentCard && !isFlipped) {
        event.preventDefault();
        setIsFlipped(true);
      } else if (isFlipped && currentCard && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault();
        handleRate(Number(event.key) as 1 | 2 | 3 | 4);
      } else if (event.key.toLowerCase() === 'z' && undoStack.length > 0) {
        event.preventDefault();
        handleUndo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, isFlipped, handleRate, handleUndo, undoStack.length]);

  const completed = initialCount > 0 ? Math.min(reviewedCount, initialCount) : 0;
  const progressPct = initialCount > 0 ? Math.min(100, (completed / initialCount) * 100) : 0;

  return (
    <div className="mx-auto w-full max-w-[680px] flex flex-col gap-8">
      <header className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <a
            href="/"
            className="inline-flex items-center gap-2 text-[13px] text-[#9A898C] hover:text-[#F2EAE5] py-2 min-h-[40px] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Dashboard</span>
          </a>

          <div className="flex items-center gap-4">
            {undoStack.length > 0 && (
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex items-center gap-1.5 text-[12.5px] text-[#9A898C] hover:text-[#F2EAE5] py-1.5 px-2.5 min-h-[38px] rounded-[4px] border border-[#241216] hover:border-[#331920] transition-colors"
                title="Undo last rating (Z)"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Undo</span>
                <kbd className="hidden sm:inline tabular text-[10.5px] text-[#C9A694] ml-0.5">Z</kbd>
              </button>
            )}
            <span className="tabular text-[13px] text-[#C9A694]">
              {initialCount > 0 ? `${Math.min(reviewedCount + (currentCard ? 1 : 0), initialCount)} / ${initialCount}` : '0 / 0'}
            </span>
          </div>
        </div>

        <div>
          <h1 className="font-editorial text-[30px] leading-tight text-[#F2EAE5]">
            {deckTitle}
            {practiceAllMode && (
              <em className="italic text-[#9A898C] text-[22px] ml-2">Practice ahead</em>
            )}
          </h1>
          <div className="mt-3 h-[2px] w-full bg-[#1C0E12] overflow-hidden">
            <div
              className="h-full bg-[#991732] transition-[width] duration-300 ease-luxury"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </header>

      {loading ? (
        <div className="glass-surface rounded-[8px] p-10 min-h-[340px] flex items-center justify-center">
          <p className="text-[14px] text-[#88767A]">Loading cards scheduled by FSRS...</p>
        </div>
      ) : error ? (
        <div className="border border-[#331920] bg-[#10090B] rounded-[8px] p-8 text-center">
          <p className="text-[14px] text-[#DC5367]">{error}</p>
          <button
            type="button"
            onClick={() => loadQueue(false)}
            className="btn-oxblood mt-5 px-5 py-2.5 min-h-[44px] rounded-[4px] text-[13px] font-medium"
          >
            Retry
          </button>
        </div>
      ) : !currentCard ? (
        <div className="glass-surface rounded-[8px] p-10 sm:p-12 text-center space-y-6">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-full border border-[#49826B]/50 text-[#5D9B81]">
            <Check className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-editorial text-[34px] text-[#F2EAE5] leading-tight">
              {reviewedCount > 0 ? 'Session complete.' : 'Nothing due right now.'}
            </h2>
            <p className="mt-2.5 text-[14px] text-[#9A898C]">
              {reviewedCount > 0
                ? `You reviewed ${reviewedCount} ${reviewedCount === 1 ? 'card' : 'cards'} with ${Math.round(
                    (passedCount / reviewedCount) * 100
                  )}% recall.`
                : 'Every card in this queue is scheduled for a future interval.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href="/"
              className="btn-oxblood px-5 py-2.5 min-h-[44px] rounded-[4px] text-[13.5px] font-medium inline-flex items-center"
            >
              Return to Dashboard
            </a>
            <button
              type="button"
              onClick={() => loadQueue(true)}
              className="px-5 py-2.5 min-h-[44px] rounded-[4px] border border-[#331920] text-[13.5px] text-[#F2EAE5] hover:border-[#C9A694]/50 transition-colors"
            >
              Practice deck ahead
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentCard.id + '-' + currentCard.reps}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="study-perspective"
            >
              <div className={`study-card-inner ${isFlipped ? 'is-flipped' : ''}`}>
                {/* Front Face */}
                <div className="study-card-face glass-surface specular-card rounded-[8px] p-7 sm:p-10 min-h-[340px] flex flex-col justify-between shadow-[0_24px_70px_rgba(0,0,0,0.5)]">
                  <div className="flex items-center justify-between gap-3 text-[12px] text-[#88767A]">
                    <span>{currentCard.deckTitle ?? deckTitle}</span>
                    {currentCard.noteTitle && (
                      <a
                        href={`/notes?note=${encodeURIComponent(currentCard.noteId ?? '')}`}
                        className="text-[#C9A694] hover:underline"
                      >
                        {currentCard.noteTitle}
                      </a>
                    )}
                  </div>

                  <div
                    className="prose-recall text-[17px] sm:text-[18.5px] leading-[1.6] my-8"
                    dangerouslySetInnerHTML={{ __html: frontHtml }}
                  />

                  <div className="flex items-center justify-between pt-4 border-t border-[#241216] text-[12px] text-[#88767A]">
                    <span className="tabular">
                      {currentCard.state === 0
                        ? 'New card'
                        : `Stability ${currentCard.stability.toFixed(1)}d`}
                    </span>
                    <span>Prompt</span>
                  </div>
                </div>

                {/* Back Face */}
                <div className="study-card-face study-card-back glass-surface specular-card rounded-[8px] p-7 sm:p-10 min-h-[340px] flex flex-col justify-between shadow-[0_24px_70px_rgba(0,0,0,0.5)] overflow-y-auto">
                  <div className="flex items-center justify-between gap-3 text-[12px] text-[#88767A]">
                    <span>Answer</span>
                    {currentCard.noteTitle && (
                      <a
                        href={`/notes?note=${encodeURIComponent(currentCard.noteId ?? '')}`}
                        className="text-[#C9A694] hover:underline"
                      >
                        Source note
                      </a>
                    )}
                  </div>

                  <div className="my-6 space-y-5">
                    <div
                      className="text-[13.5px] text-[#9A898C] pb-4 border-b border-[#241216] prose-recall"
                      dangerouslySetInnerHTML={{ __html: frontHtml }}
                    />
                    <div
                      className="prose-recall text-[16.5px] sm:text-[17.5px] leading-[1.65]"
                      dangerouslySetInnerHTML={{ __html: backHtml }}
                    />
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-[#241216] text-[12px] text-[#88767A]">
                    <span className="tabular">Reps {currentCard.reps} · Lapses {currentCard.lapses}</span>
                    <span>Rate recall below</span>
                  </div>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {!isFlipped ? (
            <button
              type="button"
              onClick={() => setIsFlipped(true)}
              className="btn-oxblood w-full py-3.5 min-h-[52px] rounded-[6px] text-[14px] font-medium flex items-center justify-center gap-3"
            >
              <span>Reveal answer</span>
              <kbd className="tabular text-[11px] text-[#F2EAE5]/85 border border-[#C9A694]/35 px-2 py-0.5 rounded-[2px]">
                Space
              </kbd>
            </button>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {previews.map((option) => {
                const accent =
                  option.rating === 1
                    ? 'hover:border-[#DC5367]/70 text-[#DC5367]'
                    : option.rating === 2
                      ? 'hover:border-[#BF8250]/70 text-[#BF8250]'
                      : option.rating === 3
                        ? 'hover:border-[#5D9B81]/70 text-[#5D9B81]'
                        : 'hover:border-[#C9A694]/70 text-[#C9A694]';

                return (
                  <button
                    key={option.rating}
                    type="button"
                    onClick={() => handleRate(option.rating)}
                    className={`flex flex-col items-center justify-center gap-1 py-3.5 px-3 min-h-[68px] rounded-[6px] bg-[#10090B] border border-[#241216] transition-colors duration-200 ${accent}`}
                  >
                    <span className="flex items-center gap-2 text-[13.5px] font-medium">
                      <kbd className="tabular text-[11px] text-[#88767A] border border-[#331920] px-1.5 py-0.5 rounded-[2px]">
                        {option.rating}
                      </kbd>
                      <span>{option.label}</span>
                    </span>
                    <span className="tabular text-[12px] text-[#9A898C]">
                      {option.intervalLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {feedbackNote && (
            <p className="text-center text-[12px] text-[#88767A] tabular" aria-live="polite">
              {feedbackNote}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
