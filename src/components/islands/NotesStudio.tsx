import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Trash2, Save, Layers, Search, X, FilePlus2, ArrowLeft } from 'lucide-react';
import type { DeckSummary, NoteRecord } from '../../lib/types';
import { renderRichMarkdown } from '../../lib/markdown';
import { extractQuickCards, normalizeTitleKey } from '../../lib/wikilinks';
import { cacheNotes, enqueueMutation, getCachedNotes } from '../../lib/idb';

type ViewMode = 'split' | 'edit' | 'preview';

export function NotesStudio() {
  const [decks, setDecks] = useState<DeckSummary[]>([]);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deckFilter, setDeckFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [mobileListOpen, setMobileListOpen] = useState(true);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftDeckId, setDraftDeckId] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Wikilink autocomplete state
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [wikiTrigger, setWikiTrigger] = useState<{ start: number; query: string } | null>(null);
  const [wikiIndex, setWikiIndex] = useState(0);

  // Quick card creation modal
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardFront, setCardFront] = useState('');
  const [cardBack, setCardBack] = useState('');
  const [cardSaving, setCardSaving] = useState(false);

  const hydrateNoteDraft = useCallback((note: NoteRecord) => {
    setSelectedId(note.id);
    setDraftTitle(note.title);
    setDraftDeckId(note.deckId);
    setDraftTags(note.tags.join(', '));
    setDraftContent(note.content);
    setDirty(false);
    setWikiTrigger(null);
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deckRes, noteRes] = await Promise.all([
        fetch('/api/decks'),
        fetch('/api/notes'),
      ]);
      if (!deckRes.ok || !noteRes.ok) {
        throw new Error('Failed to load workspace data.');
      }
      const deckData = await deckRes.json();
      const noteData = await noteRes.json();
      const loadedDecks: DeckSummary[] = deckData.decks ?? [];
      const loadedNotes: NoteRecord[] = noteData.notes ?? [];
      setDecks(loadedDecks);
      setNotes(loadedNotes);
      cacheNotes(loadedNotes).catch(() => {});

      const params = new URLSearchParams(window.location.search);
      const targetNoteId = params.get('note');
      const wantsNew = params.get('new') === '1';

      if (wantsNew) {
        setSelectedId(null);
        setDraftTitle('');
        setDraftDeckId(loadedDecks[0]?.id ?? '');
        setDraftTags('');
        setDraftContent('');
        setDirty(false);
        setMobileListOpen(false);
      } else if (targetNoteId) {
        const found = loadedNotes.find((n) => n.id === targetNoteId);
        if (found) {
          hydrateNoteDraft(found);
          setMobileListOpen(false);
        } else if (loadedNotes[0]) {
          hydrateNoteDraft(loadedNotes[0]);
        }
      } else if (loadedNotes[0]) {
        hydrateNoteDraft(loadedNotes[0]);
      }
    } catch (err) {
      const cached = await getCachedNotes();
      if (cached.length > 0) {
        setNotes(cached);
        hydrateNoteDraft(cached[0]);
        setStatusMessage('Offline mode: showing cached notes.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not load notes.');
      }
    } finally {
      setLoading(false);
    }
  }, [hydrateNoteDraft]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (deckFilter !== 'all' && n.deckId !== deckFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, deckFilter, searchQuery]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? null,
    [notes, selectedId]
  );

  const previewHtml = useMemo(
    () => renderRichMarkdown(draftContent, { enableWikilinks: true }),
    [draftContent]
  );

  const quickCardCandidates = useMemo(
    () => extractQuickCards(draftContent),
    [draftContent]
  );

  const wikiSuggestions = useMemo(() => {
    if (!wikiTrigger) return [];
    const q = wikiTrigger.query.toLowerCase();
    return notes
      .filter((n) => n.id !== selectedId && n.title.toLowerCase().includes(q))
      .slice(0, 6);
  }, [wikiTrigger, notes, selectedId]);

  const handleSave = useCallback(async () => {
    const title = draftTitle.trim();
    const deckId = draftDeckId || decks[0]?.id;
    if (!title || !deckId) {
      setStatusMessage('Provide a title and select a deck before saving.');
      return;
    }

    const tags = draftTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setSaving(true);
    setStatusMessage(null);

    try {
      if (!navigator.onLine && selectedId) {
        await enqueueMutation({
          entity: 'note',
          action: 'upsert',
          payload: {
            id: selectedId,
            deckId,
            title,
            content: draftContent,
            tags,
            updatedAt: new Date().toISOString(),
            deletedAt: null,
          },
        });
        setDirty(false);
        setStatusMessage('Saved to offline queue.');
        return;
      }

      const res = selectedId
        ? await fetch(`/api/notes/${encodeURIComponent(selectedId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deckId, title, content: draftContent, tags }),
          })
        : await fetch('/api/notes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deckId, title, content: draftContent, tags }),
          });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not save note.');
      }

      const data = await res.json();
      const saved: NoteRecord = data.note;

      // Refresh notes list so backlinks reflect any new [[wikilinks]].
      const refreshRes = await fetch('/api/notes');
      if (refreshRes.ok) {
        const refreshed = await refreshRes.json();
        setNotes(refreshed.notes ?? []);
        cacheNotes(refreshed.notes ?? []).catch(() => {});
      } else {
        setNotes((prev) => {
          const exists = prev.some((n) => n.id === saved.id);
          return exists ? prev.map((n) => (n.id === saved.id ? saved : n)) : [saved, ...prev];
        });
      }

      setSelectedId(saved.id);
      setDirty(false);
      setStatusMessage('Saved note and updated graph links.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }, [draftTitle, draftDeckId, draftTags, draftContent, selectedId, decks]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'Escape' && cardModalOpen) {
        setCardModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave, cardModalOpen]);

  function startNewNote() {
    setSelectedId(null);
    setDraftTitle('');
    setDraftDeckId(deckFilter !== 'all' ? deckFilter : decks[0]?.id ?? '');
    setDraftTags('');
    setDraftContent('');
    setDirty(false);
    setStatusMessage(null);
    setMobileListOpen(false);
  }

  async function handleDeleteNote() {
    if (!selectedId) return;
    if (!window.confirm(`Delete "${draftTitle || 'this note'}"? Linked cards remain in the deck.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/notes/${encodeURIComponent(selectedId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Delete failed');
      const remaining = notes.filter((n) => n.id !== selectedId);
      setNotes(remaining);
      cacheNotes(remaining).catch(() => {});
      if (remaining[0]) {
        hydrateNoteDraft(remaining[0]);
      } else {
        startNewNote();
      }
      setStatusMessage('Note removed.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  function handleContentChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const value = e.target.value;
    const cursor = e.target.selectionStart ?? value.length;
    setDraftContent(value);
    setDirty(true);

    const beforeCursor = value.slice(0, cursor);
    const openIdx = beforeCursor.lastIndexOf('[[');
    const closeIdx = beforeCursor.lastIndexOf(']]');
    if (openIdx !== -1 && openIdx > closeIdx) {
      const query = beforeCursor.slice(openIdx + 2);
      if (!query.includes('\n') && query.length <= 48) {
        setWikiTrigger({ start: openIdx, query });
        setWikiIndex(0);
        return;
      }
    }
    setWikiTrigger(null);
  }

  function insertWikilink(targetTitle: string) {
    if (!wikiTrigger || !textareaRef.current) return;
    const el = textareaRef.current;
    const cursor = el.selectionStart ?? draftContent.length;
    const before = draftContent.slice(0, wikiTrigger.start);
    const after = draftContent.slice(cursor);
    const inserted = `[[${targetTitle}]]`;
    const nextContent = `${before}${inserted}${after}`;
    setDraftContent(nextContent);
    setDirty(true);
    setWikiTrigger(null);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = before.length + inserted.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function handleEditorKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!wikiTrigger || wikiSuggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setWikiIndex((i) => (i + 1) % wikiSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setWikiIndex((i) => (i - 1 + wikiSuggestions.length) % wikiSuggestions.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      insertWikilink(wikiSuggestions[wikiIndex].title);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setWikiTrigger(null);
    }
  }

  function openCardFromSelection() {
    const el = textareaRef.current;
    let selectedText = '';
    if (el && el.selectionStart !== el.selectionEnd) {
      selectedText = draftContent.slice(el.selectionStart, el.selectionEnd).trim();
    } else {
      selectedText = window.getSelection()?.toString().trim() ?? '';
    }
    setCardFront(selectedText || (draftTitle ? `Explain ${draftTitle}.` : ''));
    setCardBack('');
    setCardModalOpen(true);
  }

  async function handleCreateCard(e: React.FormEvent) {
    e.preventDefault();
    const deckId = draftDeckId || decks[0]?.id;
    if (!deckId || !cardFront.trim() || !cardBack.trim()) return;
    setCardSaving(true);
    try {
      const res = await fetch('/api/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deckId,
          noteId: selectedId,
          front: cardFront.trim(),
          back: cardBack.trim(),
          cardType: 'basic',
        }),
      });
      if (!res.ok) throw new Error('Failed to create card');
      setCardModalOpen(false);
      setCardFront('');
      setCardBack('');
      setStatusMessage('Flashcard created and queued for review.');
      if (selectedId) {
        setNotes((prev) =>
          prev.map((n) => (n.id === selectedId ? { ...n, cardCount: (n.cardCount ?? 0) + 1 } : n))
        );
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Card creation failed.');
    } finally {
      setCardSaving(false);
    }
  }

  async function handleImportQuickCards() {
    const deckId = draftDeckId || decks[0]?.id;
    if (!deckId || quickCardCandidates.length === 0) return;
    setStatusMessage(`Importing ${quickCardCandidates.length} cards...`);
    let created = 0;
    for (const pair of quickCardCandidates) {
      const res = await fetch('/api/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deckId,
          noteId: selectedId,
          front: pair.front,
          back: pair.back,
          cardType: 'basic',
        }),
      });
      if (res.ok) created++;
    }
    setStatusMessage(`Imported ${created} Q::A flashcards.`);
    if (selectedId) {
      setNotes((prev) =>
        prev.map((n) => (n.id === selectedId ? { ...n, cardCount: (n.cardCount ?? 0) + created } : n))
      );
    }
  }

  function handlePreviewClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-wikilink]');
    if (!target) return;
    const raw = decodeURIComponent(target.dataset.wikilink ?? '');
    const key = normalizeTitleKey(raw);
    const match = notes.find((n) => normalizeTitleKey(n.title) === key);
    if (match) {
      hydrateNoteDraft(match);
    } else {
      setStatusMessage(`No note titled "${raw}" yet. Click New note to create it.`);
    }
  }

  if (loading) {
    return (
      <div className="p-8 text-[14px] text-[#88767A]" aria-busy="true">
        Loading notes workspace...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8">
        <p className="text-[14px] text-[#DC5367]">{error}</p>
        <button
          type="button"
          onClick={loadWorkspace}
          className="btn-oxblood mt-4 px-5 py-2.5 min-h-[44px] rounded-[4px] text-[13px]"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] min-h-[calc(100dvh-62px)] md:min-h-dvh">
      {/* Left Note List Column */}
      <section
        aria-label="Notes list"
        className={`${
          mobileListOpen ? 'flex' : 'hidden'
        } lg:flex flex-col border-b lg:border-b-0 lg:border-r border-[#241216] bg-[#0B0607] min-h-0`}
      >
        <div className="p-5 border-b border-[#241216] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-editorial text-[26px] text-[#F2EAE5] leading-none">Notes</h1>
            <button
              type="button"
              onClick={startNewNote}
              className="btn-oxblood inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-[4px] text-[12.5px] font-medium"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>New</span>
            </button>
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#88767A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <label htmlFor="notes-search" className="sr-only">
              Filter notes
            </label>
            <input
              id="notes-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter notes or tags..."
              className="w-full pl-9 pr-3 py-2 min-h-[40px] rounded-[4px] bg-[#060304] border border-[#241216] text-[13px] text-[#F2EAE5] placeholder:text-[#88767A] focus:border-[#C9A694] focus:outline-none"
            />
          </div>

          <label htmlFor="notes-deck-filter" className="sr-only">
            Filter by deck
          </label>
          <select
            id="notes-deck-filter"
            value={deckFilter}
            onChange={(e) => setDeckFilter(e.target.value)}
            className="w-full px-3 py-2 min-h-[40px] rounded-[4px] bg-[#060304] border border-[#241216] text-[12.5px] text-[#9A898C] focus:border-[#C9A694] focus:outline-none"
          >
            <option value="all">All decks ({notes.length})</option>
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#1A0D10]">
          {filteredNotes.length === 0 ? (
            <p className="p-6 text-[13px] text-[#88767A]">
              No notes match this filter. Create a note to begin linking concepts.
            </p>
          ) : (
            filteredNotes.map((note) => {
              const active = note.id === selectedId;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => {
                    hydrateNoteDraft(note);
                    setMobileListOpen(false);
                  }}
                  className={`w-full text-left px-5 py-4 min-h-[68px] transition-colors relative ${
                    active
                      ? 'bg-[#140A0D] text-[#F2EAE5]'
                      : 'text-[#9A898C] hover:bg-[#10080A] hover:text-[#F2EAE5]'
                  }`}
                >
                  {active && (
                    <span
                      className="absolute left-0 top-3 bottom-3 w-[2px] bg-[#991732]"
                      aria-hidden="true"
                    />
                  )}
                  <div className="text-[14px] font-medium truncate">{note.title}</div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-[#88767A]">
                    <span className="truncate">{note.deckTitle ?? 'Unassigned'}</span>
                    <span className="tabular shrink-0">{note.cardCount ?? 0} cards</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Right Editor / Preview Workspace */}
      <section
        aria-label="Note editor"
        className={`${
          !mobileListOpen ? 'flex' : 'hidden'
        } lg:flex flex-col min-w-0 min-h-0`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-7 py-3.5 border-b border-[#241216] bg-[#080506]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileListOpen(true)}
              className="lg:hidden inline-flex items-center gap-1 text-[12.5px] text-[#9A898C] hover:text-[#F2EAE5] pr-2 min-h-[38px]"
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Notes</span>
            </button>
            <div className="inline-flex rounded-[4px] border border-[#241216] bg-[#060304] p-0.5" role="tablist">
              {(['edit', 'split', 'preview'] as ViewMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={viewMode === mode}
                  onClick={() => setViewMode(mode)}
                  className={`px-3 py-1.5 min-h-[34px] text-[12px] rounded-[3px] capitalize transition-colors ${
                    viewMode === mode
                      ? 'bg-[#180C10] text-[#F2EAE5]'
                      : 'text-[#88767A] hover:text-[#F2EAE5]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {quickCardCandidates.length > 0 && (
              <button
                type="button"
                onClick={handleImportQuickCards}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-[4px] border border-[#331920] text-[12px] text-[#C9A694] hover:border-[#C9A694]/60 transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span className="tabular">Import {quickCardCandidates.length} Q::A</span>
              </button>
            )}
            <button
              type="button"
              onClick={openCardFromSelection}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-[4px] border border-[#331920] text-[12px] text-[#F2EAE5] hover:border-[#C9A694]/50 transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-[#C9A694]" strokeWidth={1.5} aria-hidden="true" />
              <span>Create card</span>
            </button>
            {selectedId && (
              <button
                type="button"
                onClick={handleDeleteNote}
                className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded-[4px] border border-[#241216] text-[#9A898C] hover:text-[#DC5367] hover:border-[#DC5367]/50 transition-colors"
                aria-label="Delete note"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn-oxblood inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-[4px] text-[12.5px] font-medium disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>{saving ? 'Saving...' : dirty ? 'Save *' : 'Save'}</span>
            </button>
          </div>
        </div>

        {/* Metadata bar */}
        <div className="px-5 sm:px-7 py-4 border-b border-[#241216] space-y-3">
          <label htmlFor="note-title-input" className="sr-only">
            Note title
          </label>
          <input
            id="note-title-input"
            type="text"
            value={draftTitle}
            onChange={(e) => {
              setDraftTitle(e.target.value);
              setDirty(true);
            }}
            placeholder="Untitled note..."
            className="w-full bg-transparent font-editorial text-[32px] leading-tight text-[#F2EAE5] placeholder:text-[#5E4E52] focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
            <div className="flex items-center gap-2">
              <label htmlFor="note-deck-select" className="text-[#88767A]">
                Deck
              </label>
              <select
                id="note-deck-select"
                value={draftDeckId}
                onChange={(e) => {
                  setDraftDeckId(e.target.value);
                  setDirty(true);
                }}
                className="bg-[#0B0607] border border-[#241216] rounded-[4px] px-2.5 py-1.5 min-h-[34px] text-[#F2EAE5] focus:border-[#C9A694] focus:outline-none"
              >
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 flex-1 min-w-[180px]">
              <label htmlFor="note-tags-input" className="text-[#88767A]">
                Tags
              </label>
              <input
                id="note-tags-input"
                type="text"
                value={draftTags}
                onChange={(e) => {
                  setDraftTags(e.target.value);
                  setDirty(true);
                }}
                placeholder="consensus, math, fsrs"
                className="flex-1 bg-transparent border-b border-[#241216] py-1 text-[#C9A694] placeholder:text-[#88767A] focus:border-[#C9A694] focus:outline-none"
              />
            </div>
          </div>
          {statusMessage && (
            <p className="text-[12px] text-[#C9A694]" aria-live="polite">
              {statusMessage}
            </p>
          )}
        </div>

        {/* Editor & Preview Panes */}
        <div
          className={`flex-1 min-h-[420px] grid ${
            viewMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {viewMode !== 'preview' && (
            <div className="relative flex flex-col border-b xl:border-b-0 xl:border-r border-[#241216]">
              <label htmlFor="note-content-editor" className="sr-only">
                Note Markdown content
              </label>
              <textarea
                ref={textareaRef}
                id="note-content-editor"
                value={draftContent}
                onChange={handleContentChange}
                onKeyDown={handleEditorKeyDown}
                placeholder="Write Markdown, $LaTeX$, code blocks, [[Wikilinks]], or Q::A flashcard lines..."
                className="flex-1 w-full min-h-[380px] p-5 sm:p-7 bg-[#060304] text-[#F2EAE5] font-mono text-[13px] leading-[1.7] placeholder:text-[#88767A] resize-none focus:outline-none"
              />

              {/* Wikilink Autocomplete Popover */}
              {wikiTrigger && wikiSuggestions.length > 0 && (
                <div
                  className="absolute left-5 bottom-5 z-20 w-[280px] max-w-[calc(100%-2.5rem)] glass-surface rounded-[6px] overflow-hidden shadow-[0_18px_48px_rgba(0,0,0,0.65)]"
                  role="listbox"
                  aria-label="Link to note"
                >
                  <div className="px-3 py-1.5 text-[11px] text-[#88767A] border-b border-[#241216]">
                    Link note
                  </div>
                  {wikiSuggestions.map((candidate, idx) => (
                    <button
                      key={candidate.id}
                      type="button"
                      role="option"
                      aria-selected={idx === wikiIndex}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertWikilink(candidate.title);
                      }}
                      className={`w-full text-left px-3 py-2 text-[13px] flex items-center justify-between gap-2 ${
                        idx === wikiIndex
                          ? 'bg-[#7A1026]/35 text-[#F2EAE5]'
                          : 'text-[#9A898C] hover:text-[#F2EAE5]'
                      }`}
                    >
                      <span className="truncate">{candidate.title}</span>
                      <span className="text-[11px] text-[#88767A] shrink-0">
                        {candidate.deckTitle}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {viewMode !== 'edit' && (
            <div className="p-5 sm:p-7 overflow-y-auto bg-[#080506]" onClick={handlePreviewClick}>
              {draftContent.trim() ? (
                <div
                  className="prose-recall"
                  dangerouslySetInnerHTML={{ __html: previewHtml }}
                />
              ) : (
                <p className="text-[13.5px] text-[#88767A]">
                  Live preview renders Markdown, syntax-highlighted code, LaTeX math, and clickable
                  [[wikilinks]].
                </p>
              )}
            </div>
          )}
        </div>

        {/* Links Footer */}
        {selectedNote &&
          ((selectedNote.outgoingLinks?.length ?? 0) > 0 ||
            (selectedNote.incomingLinks?.length ?? 0) > 0) && (
            <footer className="px-5 sm:px-7 py-4 border-t border-[#241216] bg-[#0B0607] flex flex-wrap gap-x-8 gap-y-3 text-[12.5px]">
              {(selectedNote.outgoingLinks?.length ?? 0) > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[#88767A]">Links to:</span>
                  {selectedNote.outgoingLinks!.map((link) => (
                    <button
                      key={link.targetNoteId}
                      type="button"
                      onClick={() => {
                        const target = notes.find((n) => n.id === link.targetNoteId);
                        if (target) hydrateNoteDraft(target);
                      }}
                      className="text-[#C9A694] hover:underline"
                    >
                      {link.targetTitle}
                    </button>
                  ))}
                </div>
              )}
              {(selectedNote.incomingLinks?.length ?? 0) > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[#88767A]">Backlinks:</span>
                  {selectedNote.incomingLinks!.map((link) => (
                    <button
                      key={link.sourceNoteId}
                      type="button"
                      onClick={() => {
                        const target = notes.find((n) => n.id === link.sourceNoteId);
                        if (target) hydrateNoteDraft(target);
                      }}
                      className="text-[#9A898C] hover:text-[#F2EAE5] underline underline-offset-4 decoration-[#331920]"
                    >
                      {link.sourceTitle}
                    </button>
                  ))}
                </div>
              )}
            </footer>
          )}
      </section>

      {/* Create Card from Selection Modal */}
      <AnimatePresence>
        {cardModalOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCardModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-card-heading"
          >
            <motion.form
              onSubmit={handleCreateCard}
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="w-full max-w-[520px] glass-surface rounded-[8px] p-6 space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
            >
              <div className="flex items-center justify-between border-b border-[#241216] pb-3">
                <h2 id="create-card-heading" className="font-editorial text-[26px] text-[#F2EAE5]">
                  Create flashcard
                </h2>
                <button
                  type="button"
                  onClick={() => setCardModalOpen(false)}
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-[#9A898C] hover:text-[#F2EAE5]"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>

              <div>
                <label htmlFor="card-front-input" className="block text-[12.5px] text-[#9A898C] mb-1.5">
                  Front (supports Markdown & LaTeX)
                </label>
                <textarea
                  id="card-front-input"
                  required
                  rows={3}
                  value={cardFront}
                  onChange={(e) => setCardFront(e.target.value)}
                  className="w-full p-3 rounded-[4px] bg-[#060304] border border-[#241216] text-[13.5px] text-[#F2EAE5] focus:border-[#C9A694] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="card-back-input" className="block text-[12.5px] text-[#9A898C] mb-1.5">
                  Back
                </label>
                <textarea
                  id="card-back-input"
                  required
                  rows={4}
                  value={cardBack}
                  onChange={(e) => setCardBack(e.target.value)}
                  placeholder="Write a crisp answer or formula..."
                  className="w-full p-3 rounded-[4px] bg-[#060304] border border-[#241216] text-[13.5px] text-[#F2EAE5] placeholder:text-[#88767A] focus:border-[#C9A694] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCardModalOpen(false)}
                  className="px-4 py-2.5 min-h-[42px] text-[13px] text-[#9A898C] hover:text-[#F2EAE5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={cardSaving}
                  className="btn-oxblood px-5 py-2.5 min-h-[42px] rounded-[4px] text-[13px] font-medium disabled:opacity-60"
                >
                  {cardSaving ? 'Saving...' : 'Save card'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
