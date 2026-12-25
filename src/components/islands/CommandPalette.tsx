import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  Layers,
  FileText,
  GitBranch,
  Plus,
  RefreshCw,
  BookOpen,
} from 'lucide-react';
import type { CardRecord, DeckSummary, NoteRecord } from '../../lib/types';

interface PaletteItem {
  id: string;
  group: 'Actions' | 'Decks' | 'Notes' | 'Cards';
  title: string;
  subtitle?: string;
  href?: string;
  onSelect?: () => void;
  icon: typeof Layers;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onTriggerSync: () => Promise<void>;
}

function fuzzyMatch(query: string, text: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const target = text.toLowerCase();
  if (target.includes(q)) return true;
  let qi = 0;
  for (let i = 0; i < target.length && qi < q.length; i++) {
    if (target[i] === q[qi]) qi++;
  }
  return qi === q.length;
}

export function CommandPalette({ open, onClose, onTriggerSync }: CommandPaletteProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [decks, setDecks] = useState<DeckSummary[]>([]);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [cards, setCards] = useState<CardRecord[]>([]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    setLoading(true);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);

    Promise.all([
      fetch('/api/decks').then((r) => (r.ok ? r.json() : { decks: [] })),
      fetch('/api/notes').then((r) => (r.ok ? r.json() : { notes: [] })),
      fetch('/api/cards').then((r) => (r.ok ? r.json() : { cards: [] })),
    ])
      .then(([deckRes, noteRes, cardRes]) => {
        setDecks(deckRes.decks ?? []);
        setNotes(noteRes.notes ?? []);
        setCards(cardRes.cards ?? []);
      })
      .catch(() => {
        // Offline fallback keeps actions usable even without network.
      })
      .finally(() => setLoading(false));

    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'act-review',
        group: 'Actions',
        title: 'Start due review session',
        subtitle: 'Open combined FSRS queue',
        href: '/review/all',
        icon: Layers,
      },
      {
        id: 'act-new-note',
        group: 'Actions',
        title: 'New note',
        subtitle: 'Open Notes studio in draft mode',
        href: '/notes?new=1',
        icon: Plus,
      },
      {
        id: 'act-new-card',
        group: 'Actions',
        title: 'New flashcard',
        subtitle: 'Add a card to a deck',
        href: decks[0] ? `/decks/${decks[0].id}?newCard=1` : '/notes',
        icon: BookOpen,
      },
      {
        id: 'act-graph',
        group: 'Actions',
        title: 'Open knowledge graph',
        subtitle: 'Inspect linked note topology',
        href: '/graph',
        icon: GitBranch,
      },
      {
        id: 'act-sync',
        group: 'Actions',
        title: 'Sync now',
        subtitle: 'Flush local offline mutation queue',
        onSelect: () => {
          onTriggerSync();
          onClose();
        },
        icon: RefreshCw,
      },
    ];

    const deckItems: PaletteItem[] = decks.map((d) => ({
      id: `deck-${d.id}`,
      group: 'Decks',
      title: d.title,
      subtitle: `${d.counts.due} due · ${d.counts.total} cards`,
      href: `/decks/${d.id}`,
      icon: Layers,
    }));

    const noteItems: PaletteItem[] = notes.map((n) => ({
      id: `note-${n.id}`,
      group: 'Notes',
      title: n.title,
      subtitle: n.deckTitle ?? 'Note',
      href: `/notes?note=${encodeURIComponent(n.id)}`,
      icon: FileText,
    }));

    const cardItems: PaletteItem[] = cards.slice(0, 30).map((c) => ({
      id: `card-${c.id}`,
      group: 'Cards',
      title: c.front.length > 84 ? `${c.front.slice(0, 81)}...` : c.front,
      subtitle: c.deckTitle ?? 'Card',
      href: `/decks/${c.deckId}`,
      icon: BookOpen,
    }));

    const all = [...actions, ...deckItems, ...noteItems, ...cardItems];
    if (!query.trim()) {
      return [...actions, ...deckItems.slice(0, 4), ...noteItems.slice(0, 6)];
    }
    return all
      .filter(
        (item) =>
          fuzzyMatch(query, item.title) ||
          (item.subtitle ? fuzzyMatch(query, item.subtitle) : false)
      )
      .slice(0, 18);
  }, [query, decks, notes, cards, onClose, onTriggerSync]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (event.key === 'Enter' && items[activeIndex]) {
        event.preventDefault();
        const chosen = items[activeIndex];
        if (chosen.onSelect) {
          chosen.onSelect();
        } else if (chosen.href) {
          onClose();
          window.location.href = chosen.href;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/65"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            className="w-full max-w-[560px] glass-surface rounded-[8px] overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
            initial={{ opacity: 0, y: -12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.985 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#241216]">
              <Search className="w-4 h-4 text-[#C9A694] shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <label htmlFor="recall-command-input" className="sr-only">
                Search decks, notes, cards, or actions
              </label>
              <input
                ref={inputRef}
                id="recall-command-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search decks, notes, cards, or commands..."
                className="w-full bg-transparent text-[14px] text-[#F2EAE5] placeholder:text-[#88767A] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                className="tabular text-[11px] text-[#88767A] border border-[#241216] px-1.5 py-0.5 rounded-[2px] hover:text-[#F2EAE5]"
                aria-label="Close command palette"
              >
                Esc
              </button>
            </div>

            <div className="max-h-[380px] overflow-y-auto py-2">
              {loading && items.length === 0 ? (
                <p className="px-4 py-8 text-center text-[13px] text-[#88767A]">
                  Loading workspace index...
                </p>
              ) : items.length === 0 ? (
                <p className="px-4 py-8 text-center text-[13px] text-[#88767A]">
                  No matching decks, notes, or cards for "{query}".
                </p>
              ) : (
                items.map((item, idx) => {
                  const Icon = item.icon;
                  const selected = idx === activeIndex;
                  const showGroup = idx === 0 || items[idx - 1].group !== item.group;
                  return (
                    <div key={item.id}>
                      {showGroup && (
                        <div className="px-4 pt-2.5 pb-1 text-[11px] font-medium text-[#88767A]">
                          {item.group}
                        </div>
                      )}
                      {item.href ? (
                        <a
                          href={item.href}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={onClose}
                          className={`flex items-center justify-between gap-3 px-4 py-2.5 min-h-[44px] text-[13.5px] transition-colors ${
                            selected
                              ? 'bg-[#7A1026]/28 text-[#F2EAE5]'
                              : 'text-[#9A898C] hover:text-[#F2EAE5]'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${selected ? 'text-[#C9A694]' : 'text-[#88767A]'}`}
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.title}</span>
                          </span>
                          {item.subtitle && (
                            <span className="text-[12px] text-[#88767A] shrink-0 max-w-[180px] truncate">
                              {item.subtitle}
                            </span>
                          )}
                        </a>
                      ) : (
                        <button
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => item.onSelect?.()}
                          className={`flex items-center justify-between gap-3 w-full text-left px-4 py-2.5 min-h-[44px] text-[13.5px] transition-colors ${
                            selected
                              ? 'bg-[#7A1026]/28 text-[#F2EAE5]'
                              : 'text-[#9A898C] hover:text-[#F2EAE5]'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${selected ? 'text-[#C9A694]' : 'text-[#88767A]'}`}
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.title}</span>
                          </span>
                          {item.subtitle && (
                            <span className="text-[12px] text-[#88767A] shrink-0">
                              {item.subtitle}
                            </span>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#241216] text-[11px] text-[#88767A]">
              <span>Navigate with ↑ ↓ and Enter</span>
              <span className="tabular">RecallOS Index</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
