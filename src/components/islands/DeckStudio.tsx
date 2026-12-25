import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Plus, Trash2, Pencil, X } from 'lucide-react';
import type { CardRecord, DeckSummary, NoteRecord } from '../../lib/types';

interface DeckStudioProps {
  deckId: string;
}

const STATE_LABEL: Record<number, { label: string; color: string }> = {
  0: { label: 'New', color: 'text-[#88767A]' },
  1: { label: 'Learning', color: 'text-[#BF8250]' },
  2: { label: 'Review', color: 'text-[#5D9B81]' },
  3: { label: 'Relearning', color: 'text-[#DC5367]' },
};

export function DeckStudio({ deckId }: DeckStudioProps) {
  const [deck, setDeck] = useState<DeckSummary | null>(null);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [cards, setCards] = useState<CardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cardFilter, setCardFilter] = useState<'all' | 'due' | 'new' | 'review'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CardRecord | null>(null);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [noteId, setNoteId] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const loadDeck = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/decks/${encodeURIComponent(deckId)}`);
      if (!res.ok) throw new Error(res.status === 404 ? 'Deck not found.' : 'Failed to load deck.');
      const data = await res.json();
      setDeck(data.deck);
      setNotes(data.notes ?? []);
      setCards(data.cards ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load deck.');
    } finally {
      setLoading(false);
    }
  }, [deckId]);

  useEffect(() => {
    loadDeck();
    const params = new URLSearchParams(window.location.search);
    if (params.get('newCard') === '1') {
      setModalOpen(true);
    }
  }, [loadDeck]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  function openNewCard() {
    setEditingCard(null);
    setFront('');
    setBack('');
    setNoteId(notes[0]?.id ?? '');
    setModalOpen(true);
  }

  function openEditCard(card: CardRecord) {
    setEditingCard(card);
    setFront(card.front);
    setBack(card.back);
    setNoteId(card.noteId ?? '');
    setModalOpen(true);
  }

  async function handleSaveCard(e: React.FormEvent) {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    setSaving(true);
    try {
      const res = editingCard
        ? await fetch(`/api/cards/${encodeURIComponent(editingCard.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              front: front.trim(),
              back: back.trim(),
              noteId: noteId || null,
            }),
          })
        : await fetch('/api/cards', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              deckId,
              front: front.trim(),
              back: back.trim(),
              noteId: noteId || null,
            }),
          });
      if (!res.ok) throw new Error('Could not save card.');
      setModalOpen(false);
      await loadDeck();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCard(id: string) {
    if (!window.confirm('Delete this flashcard?')) return;
    const res = await fetch(`/api/cards/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) await loadDeck();
  }

  async function handleDeleteDeck() {
    if (!deck) return;
    if (!window.confirm(`Delete deck "${deck.title}" along with its notes and cards?`)) return;
    const res = await fetch(`/api/decks/${encodeURIComponent(deck.id)}`, { method: 'DELETE' });
    if (res.ok) window.location.href = '/';
  }

  if (loading) {
    return <p className="text-[14px] text-[#88767A]">Loading deck...</p>;
  }

  if (error || !deck) {
    return (
      <div className="space-y-4">
        <p className="text-[14px] text-[#DC5367]">{error ?? 'Deck not found.'}</p>
        <a href="/" className="inline-flex text-[13.5px] text-[#C9A694] hover:underline">
          Return to Dashboard
        </a>
      </div>
    );
  }

  const now = Date.now();
  const visibleCards = cards.filter((c) => {
    if (cardFilter === 'due') return new Date(c.due).getTime() <= now;
    if (cardFilter === 'new') return c.state === 0;
    if (cardFilter === 'review') return c.state === 2;
    return true;
  });

  return (
    <div className="space-y-12">
      <header className="space-y-6 border-b border-[#241216] pb-8">
        <a
          href="/"
          className="inline-flex items-center gap-2 text-[13px] text-[#9A898C] hover:text-[#F2EAE5]"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          <span>Dashboard</span>
        </a>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-[640px]">
            <h1 className="font-editorial text-[clamp(2.2rem,4.5vw,3.3rem)] leading-[1.06] text-[#F2EAE5]">
              {deck.title}
            </h1>
            {deck.description && (
              <p className="mt-3 text-[14.5px] text-[#9A898C]">{deck.description}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href={`/review/${deck.id}`}
              className="btn-oxblood px-5 py-2.5 min-h-[44px] rounded-[4px] text-[13.5px] font-medium inline-flex items-center"
            >
              Study {deck.counts.due > 0 ? `(${deck.counts.due} due)` : 'deck'}
            </a>
            <button
              type="button"
              onClick={openNewCard}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[4px] border border-[#331920] text-[13px] text-[#F2EAE5] hover:border-[#C9A694]/50 transition-colors"
            >
              <Plus className="w-4 h-4 text-[#C9A694]" strokeWidth={1.5} aria-hidden="true" />
              <span>Add card</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteDeck}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[4px] border border-[#241216] text-[#9A898C] hover:text-[#DC5367] hover:border-[#DC5367]/50 transition-colors"
              aria-label="Delete deck"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-x-8 gap-y-2 text-[13px] tabular text-[#9A898C]">
          <span>{deck.counts.total} total cards</span>
          <span className="text-[#DC5367]">{deck.counts.due} due</span>
          <span className="text-[#5D9B81]">{deck.counts.mastered} mastered</span>
          <span>{deck.counts.notes} notes</span>
        </div>
      </header>

      {/* Cards Table */}
      <section aria-labelledby="deck-cards-heading" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 id="deck-cards-heading" className="font-editorial text-[28px] text-[#F2EAE5]">
            Flashcards
          </h2>
          <div className="inline-flex rounded-[4px] border border-[#241216] bg-[#060304] p-0.5 self-start">
            {(['all', 'due', 'new', 'review'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setCardFilter(f)}
                className={`px-3 py-1.5 min-h-[34px] text-[12px] rounded-[3px] capitalize ${
                  cardFilter === f ? 'bg-[#180C10] text-[#F2EAE5]' : 'text-[#88767A] hover:text-[#F2EAE5]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {visibleCards.length === 0 ? (
          <div className="border border-dashed border-[#331920] rounded-[6px] p-8 text-center text-[13.5px] text-[#88767A]">
            No flashcards match this filter.
          </div>
        ) : (
          <div className="border-t border-[#241216] divide-y divide-[#241216]">
            {visibleCards.map((card) => {
              const meta = STATE_LABEL[card.state] ?? STATE_LABEL[0];
              return (
                <div
                  key={card.id}
                  className="py-5 grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-4 items-start"
                >
                  <div className="min-w-0">
                    <p className="text-[13.5px] text-[#F2EAE5] break-words">{card.front}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] text-[#9A898C] break-words line-clamp-3">
                      {card.back}
                    </p>
                  </div>
                  <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                    <div className="text-right">
                      <span className={`block text-[12px] ${meta.color}`}>{meta.label}</span>
                      <span className="tabular text-[11.5px] text-[#88767A]">
                        {card.stability > 0 ? `S ${card.stability.toFixed(1)}d` : 'Unseen'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditCard(card)}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-[#9A898C] hover:text-[#F2EAE5]"
                        aria-label="Edit card"
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCard(card.id)}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-[#9A898C] hover:text-[#DC5367]"
                        aria-label="Delete card"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Linked Notes */}
      <section aria-labelledby="deck-notes-heading" className="space-y-5">
        <div className="flex items-center justify-between border-b border-[#241216] pb-3">
          <h2 id="deck-notes-heading" className="font-editorial text-[28px] text-[#F2EAE5]">
            Linked notes
          </h2>
          <a href="/notes?new=1" className="text-[12.5px] text-[#C9A694] hover:underline">
            New note
          </a>
        </div>
        {notes.length === 0 ? (
          <p className="text-[13.5px] text-[#88767A]">No notes attached to this deck yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {notes.map((note) => (
              <a
                key={note.id}
                href={`/notes?note=${encodeURIComponent(note.id)}`}
                className="block p-5 rounded-[6px] bg-[#10090B] border border-[#241216] hover:border-[#331920] transition-colors"
              >
                <h3 className="font-editorial text-[22px] text-[#F2EAE5]">{note.title}</h3>
                {note.tags.length > 0 && (
                  <p className="mt-2 text-[12px] text-[#88767A] truncate">
                    {note.tags.join(' · ')}
                  </p>
                )}
              </a>
            ))}
          </div>
        )}
      </section>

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
            aria-labelledby="deck-card-modal-title"
          >
            <motion.form
              onSubmit={handleSaveCard}
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="w-full max-w-[520px] glass-surface rounded-[8px] p-6 space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
            >
              <div className="flex items-center justify-between border-b border-[#241216] pb-3">
                <h2 id="deck-card-modal-title" className="font-editorial text-[26px] text-[#F2EAE5]">
                  {editingCard ? 'Edit flashcard' : 'New flashcard'}
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-[#9A898C] hover:text-[#F2EAE5]"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>

              <div>
                <label htmlFor="deck-card-front" className="block text-[12.5px] text-[#9A898C] mb-1.5">
                  Front
                </label>
                <textarea
                  id="deck-card-front"
                  required
                  rows={3}
                  value={front}
                  onChange={(e) => setFront(e.target.value)}
                  className="w-full p-3 rounded-[4px] bg-[#060304] border border-[#241216] text-[13.5px] text-[#F2EAE5] focus:border-[#C9A694] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="deck-card-back" className="block text-[12.5px] text-[#9A898C] mb-1.5">
                  Back
                </label>
                <textarea
                  id="deck-card-back"
                  required
                  rows={4}
                  value={back}
                  onChange={(e) => setBack(e.target.value)}
                  className="w-full p-3 rounded-[4px] bg-[#060304] border border-[#241216] text-[13.5px] text-[#F2EAE5] focus:border-[#C9A694] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="deck-card-note" className="block text-[12.5px] text-[#9A898C] mb-1.5">
                  Linked note (optional)
                </label>
                <select
                  id="deck-card-note"
                  value={noteId}
                  onChange={(e) => setNoteId(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[42px] rounded-[4px] bg-[#060304] border border-[#241216] text-[13px] text-[#F2EAE5] focus:border-[#C9A694] focus:outline-none"
                >
                  <option value="">None</option>
                  {notes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 min-h-[42px] text-[13px] text-[#9A898C] hover:text-[#F2EAE5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-oxblood px-5 py-2.5 min-h-[42px] rounded-[4px] text-[13px] font-medium disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save card'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
