import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, X } from 'lucide-react';
import type { DashboardPayload, DeckSummary, HeatmapDay } from '../../lib/types';
import { cacheDashboard, getCachedDashboard } from '../../lib/idb';

interface DashboardViewProps {
  initialData: DashboardPayload | null;
}

const DECK_COLORS = ['#7A1026', '#C9A694', '#49826B', '#BF8250'];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Quiet hours';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function formatEditorialDate(): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date());
}

function formatHeatmapDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function cellColor(count: number): string {
  if (count <= 0) return '#160B0E';
  if (count <= 2) return '#4A0E1B';
  if (count <= 5) return '#7A1026';
  if (count <= 10) return '#B3273B';
  return '#C9A694';
}

export function DashboardView({ initialData }: DashboardViewProps) {
  const [data, setData] = useState<DashboardPayload | null>(initialData);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [greeting, setGreeting] = useState('Welcome back');
  const [dateLabel, setDateLabel] = useState('');
  const [activeDay, setActiveDay] = useState<HeatmapDay | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [deckTitle, setDeckTitle] = useState('');
  const [deckDescription, setDeckDescription] = useState('');
  const [deckColor, setDeckColor] = useState(DECK_COLORS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setGreeting(getGreeting());
    setDateLabel(formatEditorialDate());

    if (initialData) {
      cacheDashboard(initialData).catch(() => {});
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/dashboard');
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const payload: DashboardPayload = await res.json();
        if (!cancelled) {
          setData(payload);
          cacheDashboard(payload).catch(() => {});
        }
      } catch (err) {
        const cached = await getCachedDashboard();
        if (!cancelled) {
          if (cached) {
            setData(cached);
          } else {
            setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialData]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const weeks = useMemo<HeatmapDay[][]>(() => {
    if (!data?.heatmap.length) return [];
    const grouped: HeatmapDay[][] = [];
    for (let i = 0; i < data.heatmap.length; i += 7) {
      grouped.push(data.heatmap.slice(i, i + 7));
    }
    return grouped;
  }, [data?.heatmap]);

  async function refreshDashboard() {
    const res = await fetch('/api/dashboard');
    if (res.ok) {
      const next: DashboardPayload = await res.json();
      setData(next);
      cacheDashboard(next).catch(() => {});
    }
  }

  async function handleCreateDeck(e: React.FormEvent) {
    e.preventDefault();
    const title = deckTitle.trim();
    if (!title) {
      setFormError('Enter a deck title before saving.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/decks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description: deckDescription.trim(),
          color: deckColor,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not create deck.');
      }
      setDeckTitle('');
      setDeckDescription('');
      setDeckColor(DECK_COLORS[0]);
      setModalOpen(false);
      await refreshDashboard();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create deck.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-10" aria-busy="true">
        <div className="h-12 w-64 bg-[#140A0D] rounded-[4px] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 h-56 bg-[#10090B] border border-[#241216] rounded-[6px] animate-pulse" />
          <div className="lg:col-span-4 h-56 bg-[#10090B] border border-[#241216] rounded-[6px] animate-pulse" />
        </div>
        <p className="text-[13px] text-[#88767A]">Loading your study schedule...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="border border-[#331920] bg-[#10090B] rounded-[6px] p-8 max-w-[540px]">
        <h1 className="font-editorial text-[34px] text-[#F2EAE5] leading-tight">
          Dashboard unavailable
        </h1>
        <p className="mt-3 text-[14px] text-[#9A898C]">
          {error ?? 'Could not connect to the database.'} Check your Turso or local SQLite
          configuration and retry.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="btn-oxblood mt-6 px-5 py-2.5 min-h-[44px] rounded-[4px] text-[13.5px] font-medium"
        >
          Retry connection
        </button>
      </div>
    );
  }

  const nextDeckHref =
    data.dueTotal > 0 ? '/review/all' : data.decks[0] ? `/decks/${data.decks[0].id}` : '/notes';

  return (
    <div className="space-y-12 md:space-y-14">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-6 border-b border-[#241216]">
        <div>
          <h1 className="font-editorial text-[clamp(2.1rem,4vw,3.1rem)] leading-[1.05] text-[#F2EAE5]">
            {greeting}, <em className="italic text-[#C9A694]">operator.</em>
          </h1>
          <p className="mt-2 text-[13.5px] text-[#9A898C]">
            <span>{dateLabel || 'Active session'}</span>
            {data.streakDays > 0 && (
              <>
                <span className="mx-2 text-[#5E4E52]">/</span>
                <span className="tabular text-[#C9A694]">{data.streakDays}-day streak</span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[4px] border border-[#331920] bg-[#10090B] text-[13px] text-[#F2EAE5] hover:border-[#C9A694]/50 transition-colors"
        >
          <Plus className="w-4 h-4 text-[#C9A694]" strokeWidth={1.5} aria-hidden="true" />
          <span>New deck</span>
        </button>
      </header>

      {/* Asymmetric Split Hero: 65% focal session / 35% typographic KPI rules */}
      <section
        aria-label="Daily review summary"
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch"
      >
        <div className="lg:col-span-8 flex flex-col justify-between bg-[#10090B] border border-[#241216] rounded-[6px] p-6 sm:p-8 relative overflow-hidden">
          <div
            className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-[#7A1026] via-[#C9A694]/50 to-transparent"
            aria-hidden="true"
          />

          <div>
            <p className="text-[12.5px] text-[#9A898C] tracking-[0.02em]">
              Today&apos;s session
            </p>
            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-2">
              <span className="font-editorial text-[clamp(3rem,6vw,4.5rem)] leading-none text-[#F2EAE5]">
                {data.dueTotal}
              </span>
              <span className="text-[15px] text-[#9A898C]">
                {data.dueTotal === 1 ? 'card due for recall' : 'cards due for recall'}
              </span>
            </div>
            <p className="mt-3 text-[13.5px] text-[#88767A]">
              {data.dueTotal > 0 ? (
                <>
                  Estimated pace:{' '}
                  <span className="tabular text-[#F2EAE5]">~{data.estimatedMinutes} min</span>{' '}
                  scheduled by FSRS across {data.decks.filter((d) => d.counts.due > 0).length}{' '}
                  {data.decks.filter((d) => d.counts.due > 0).length === 1 ? 'deck' : 'decks'}.
                </>
              ) : (
                'Queue cleared. Review ahead in any deck or write a new linked note.'
              )}
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <a
              href={nextDeckHref}
              className="btn-oxblood inline-flex items-center justify-center px-6 py-3 min-h-[46px] rounded-[4px] text-[13.5px] font-medium tracking-[0.01em]"
            >
              {data.dueTotal > 0 ? 'Start review session' : 'Open decks'}
            </a>
            <a
              href="/notes"
              className="inline-flex items-center justify-center px-4 py-3 min-h-[46px] rounded-[4px] text-[13.5px] text-[#9A898C] hover:text-[#F2EAE5] transition-colors"
            >
              Write linked note
            </a>
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col justify-between">
          <div className="py-5 border-t border-b border-[#241216] flex items-baseline justify-between gap-4">
            <div>
              <p className="text-[13px] text-[#9A898C]">Retention rate</p>
              <p className="text-[11.5px] text-[#88767A] mt-0.5">Last 30 days</p>
            </div>
            <span className="tabular text-[26px] text-[#F2EAE5]">
              {data.retentionRate !== null ? `${data.retentionRate.toFixed(1)}%` : 'No logs'}
            </span>
          </div>

          <div className="py-5 border-b border-[#241216] flex items-baseline justify-between gap-4">
            <div>
              <p className="text-[13px] text-[#9A898C]">Reviewed today</p>
              <p className="text-[11.5px] text-[#88767A] mt-0.5">Logged ratings</p>
            </div>
            <span className="tabular text-[26px] text-[#F2EAE5]">{data.reviewedToday}</span>
          </div>

          <div className="py-5 border-b border-[#241216] flex items-baseline justify-between gap-4">
            <div>
              <p className="text-[13px] text-[#9A898C]">Mastered cards</p>
              <p className="text-[11.5px] text-[#88767A] mt-0.5">Stability 21d or more</p>
            </div>
            <span className="tabular text-[26px] text-[#5D9B81]">
              {data.masteredCards}
              <span className="text-[14px] text-[#88767A]"> / {data.totalCards}</span>
            </span>
          </div>
        </div>
      </section>

      {/* Decks List */}
      <section aria-labelledby="decks-heading" className="space-y-6">
        <div className="flex items-end justify-between gap-4 border-b border-[#241216] pb-3">
          <h2 id="decks-heading" className="font-editorial text-[28px] text-[#F2EAE5] leading-none">
            Decks
          </h2>
          <span className="tabular text-[12px] text-[#88767A]">
            {data.decks.length} active
          </span>
        </div>

        {data.decks.length === 0 ? (
          <div className="border border-dashed border-[#331920] rounded-[6px] p-10 text-center">
            <p className="text-[14px] text-[#9A898C]">
              No decks yet. Create your first deck to start scheduling notes and cards.
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="btn-oxblood mt-5 px-5 py-2.5 min-h-[44px] rounded-[4px] text-[13px] font-medium"
            >
              Create deck
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {data.decks.map((deck) => (
              <DeckRowCard key={deck.id} deck={deck} />
            ))}
          </div>
        )}
      </section>

      {/* 90-Day Consistency Matrix */}
      <section aria-labelledby="matrix-heading" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#241216] pb-3">
          <div>
            <h2 id="matrix-heading" className="font-editorial text-[28px] text-[#F2EAE5] leading-none">
              Consistency, <em className="italic text-[#9A898C]">90 days</em>
            </h2>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-4 text-[12px]">
            <span className="tabular text-[#C9A694] min-h-[18px]">
              {activeDay
                ? `${formatHeatmapDate(activeDay.date)}: ${activeDay.count} ${
                    activeDay.count === 1 ? 'review' : 'reviews'
                  }`
                : 'Hover or tap a day to inspect'}
            </span>
          </div>
        </div>

        <div className="bg-[#10090B] border border-[#241216] rounded-[6px] p-5 sm:p-6 overflow-x-auto">
          <div className="flex gap-[5px] min-w-[340px]" role="grid" aria-label="90-day review heatmap">
            {weeks.map((week, weekIdx) => (
              <div key={weekIdx} className="flex flex-col gap-[5px]">
                {week.map((day) => (
                  <button
                    key={day.date}
                    type="button"
                    onMouseEnter={() => setActiveDay(day)}
                    onFocus={() => setActiveDay(day)}
                    onClick={() => setActiveDay(day)}
                    aria-label={`${formatHeatmapDate(day.date)}: ${day.count} reviews`}
                    className={`w-[18px] h-[18px] sm:w-[20px] sm:h-[20px] rounded-[2px] border transition-transform duration-150 focus-visible:scale-110 ${
                      activeDay?.date === day.date
                        ? 'border-[#C9A694]'
                        : 'border-transparent hover:border-[#C9A694]/60'
                    }`}
                    style={{ backgroundColor: cellColor(day.count) }}
                  />
                ))}
              </div>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between text-[11.5px] text-[#88767A]">
            <span>90 days ago</span>
            <div className="flex items-center gap-1.5">
              <span>Less</span>
              {[0, 1, 4, 8, 12].map((sample) => (
                <span
                  key={sample}
                  className="w-3 h-3 rounded-[2px]"
                  style={{ backgroundColor: cellColor(sample) }}
                  aria-hidden="true"
                />
              ))}
              <span>More</span>
            </div>
            <span>Today</span>
          </div>
        </div>
      </section>

      {/* New Deck Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-deck-title"
          >
            <motion.form
              onSubmit={handleCreateDeck}
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[440px] glass-surface rounded-[8px] p-6 space-y-5 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
            >
              <div className="flex items-center justify-between border-b border-[#241216] pb-3">
                <h2 id="new-deck-title" className="font-editorial text-[26px] text-[#F2EAE5]">
                  New deck
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-[4px] text-[#9A898C] hover:text-[#F2EAE5]"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="deck-title-input" className="block text-[12.5px] text-[#9A898C] mb-1.5">
                    Title
                  </label>
                  <input
                    id="deck-title-input"
                    type="text"
                    required
                    value={deckTitle}
                    onChange={(e) => setDeckTitle(e.target.value)}
                    placeholder="e.g. Compilers & LLVM"
                    className="w-full px-3 py-2.5 min-h-[44px] rounded-[4px] bg-[#060304] border border-[#241216] text-[14px] text-[#F2EAE5] placeholder:text-[#88767A] focus:border-[#C9A694] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="deck-desc-input" className="block text-[12.5px] text-[#9A898C] mb-1.5">
                    Description
                  </label>
                  <textarea
                    id="deck-desc-input"
                    rows={3}
                    value={deckDescription}
                    onChange={(e) => setDeckDescription(e.target.value)}
                    placeholder="Short scope of topics covered in this deck."
                    className="w-full px-3 py-2.5 rounded-[4px] bg-[#060304] border border-[#241216] text-[14px] text-[#F2EAE5] placeholder:text-[#88767A] focus:border-[#C9A694] focus:outline-none resize-none"
                  />
                </div>

                <div>
                  <span className="block text-[12.5px] text-[#9A898C] mb-2">Accent rule</span>
                  <div className="flex items-center gap-3">
                    {DECK_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setDeckColor(hex)}
                        aria-label={`Select color ${hex}`}
                        aria-pressed={deckColor === hex}
                        className={`w-8 h-8 rounded-[4px] border-2 transition-transform ${
                          deckColor === hex ? 'border-[#F2EAE5] scale-105' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {formError && (
                <p className="text-[12.5px] text-[#DC5367]" role="alert">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 min-h-[44px] text-[13px] text-[#9A898C] hover:text-[#F2EAE5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-oxblood px-5 py-2.5 min-h-[44px] rounded-[4px] text-[13px] font-medium disabled:opacity-60"
                >
                  {submitting ? 'Creating...' : 'Create deck'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DeckRowCard({ deck }: { deck: DeckSummary }) {
  const total = Math.max(1, deck.counts.total);
  const newPct = (deck.counts.new / total) * 100;
  const learningPct = (deck.counts.learning / total) * 100;
  const reviewPct = (deck.counts.review / total) * 100;

  return (
    <article className="flex flex-col justify-between bg-[#10090B] border border-[#241216] hover:border-[#331920] rounded-[6px] p-6 transition-colors duration-200">
      <div>
        <div className="flex items-start justify-between gap-3">
          <a href={`/decks/${deck.id}`} className="group min-w-0">
            <h3 className="font-editorial text-[24px] leading-tight text-[#F2EAE5] group-hover:text-[#C9A694] transition-colors">
              {deck.title}
            </h3>
          </a>
          <span
            className={`tabular text-[12px] shrink-0 pt-1 ${
              deck.counts.due > 0 ? 'text-[#DC5367]' : 'text-[#5D9B81]'
            }`}
          >
            {deck.counts.due > 0 ? `${deck.counts.due} due` : 'Caught up'}
          </span>
        </div>

        <p className="mt-2.5 text-[13px] text-[#9A898C] line-clamp-2 min-h-[40px]">
          {deck.description || 'No description added yet.'}
        </p>

        {/* 2px hairline progress track */}
        <div
          className="mt-6 h-[2px] w-full bg-[#1C0E12] flex overflow-hidden"
          aria-label={`Progress: ${deck.counts.new} new, ${deck.counts.learning} learning, ${deck.counts.review} review`}
        >
          <span style={{ width: `${reviewPct}%`, backgroundColor: '#49826B' }} />
          <span style={{ width: `${learningPct}%`, backgroundColor: '#BF8250' }} />
          <span style={{ width: `${newPct}%`, backgroundColor: '#5E4E52' }} />
        </div>

        <div className="mt-2.5 flex items-center justify-between text-[11.5px] text-[#88767A] tabular">
          <span>{deck.counts.review} rev</span>
          <span>{deck.counts.learning} lrn</span>
          <span>{deck.counts.new} new</span>
        </div>
      </div>

      <div className="mt-6 pt-4 border-t border-[#241216] flex items-center justify-between gap-3">
        <a
          href={`/decks/${deck.id}`}
          className="text-[12.5px] text-[#9A898C] hover:text-[#F2EAE5] py-2 min-h-[38px] inline-flex items-center transition-colors"
        >
          {deck.counts.notes} {deck.counts.notes === 1 ? 'note' : 'notes'}
        </a>
        <a
          href={`/review/${deck.id}`}
          className={`px-4 py-2 min-h-[40px] rounded-[4px] text-[12.5px] font-medium inline-flex items-center justify-center transition-colors ${
            deck.counts.due > 0
              ? 'btn-oxblood'
              : 'border border-[#331920] text-[#F2EAE5] hover:border-[#C9A694]/50'
          }`}
        >
          Study
        </a>
      </div>
    </article>
  );
}
