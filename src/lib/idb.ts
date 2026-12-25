import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  CardRecord,
  DashboardPayload,
  DeckSummary,
  GraphData,
  NoteRecord,
  OutboxMutation,
} from './types';

interface RecallDBSchema extends DBSchema {
  meta: {
    key: string;
    value: { key: string; value: unknown; updatedAt: string };
  };
  decks: {
    key: string;
    value: DeckSummary;
  };
  notes: {
    key: string;
    value: NoteRecord;
  };
  cards: {
    key: string;
    value: CardRecord;
  };
  outbox: {
    key: string;
    value: OutboxMutation;
    indexes: { 'by-created': string };
  };
}

let dbPromise: Promise<IDBPDatabase<RecallDBSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<RecallDBSchema>> | null {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
  if (!dbPromise) {
    dbPromise = openDB<RecallDBSchema>('recallos-local', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('decks')) {
          db.createObjectStore('decks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('notes')) {
          db.createObjectStore('notes', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('cards')) {
          db.createObjectStore('cards', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('outbox')) {
          const outbox = db.createObjectStore('outbox', { keyPath: 'id' });
          outbox.createIndex('by-created', 'createdAt');
        }
      },
    });
  }
  return dbPromise;
}

export const SYNC_EVENT = 'recallos:sync-status';

export type SyncStatusDetail = {
  state: 'synced' | 'syncing' | 'offline' | 'error';
  pending: number;
  lastSyncedAt?: string;
  message?: string;
};

export function emitSyncStatus(detail: SyncStatusDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<SyncStatusDetail>(SYNC_EVENT, { detail }));
}

export async function cacheDashboard(data: DashboardPayload): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const tx = db.transaction(['meta', 'decks'], 'readwrite');
  await tx.objectStore('meta').put({ key: 'dashboard', value: data, updatedAt: new Date().toISOString() });
  const deckStore = tx.objectStore('decks');
  await deckStore.clear();
  for (const deck of data.decks) {
    await deckStore.put(deck);
  }
  await tx.done;
}

export async function getCachedDashboard(): Promise<DashboardPayload | null> {
  const db = await getDb();
  if (!db) return null;
  const row = await db.get('meta', 'dashboard');
  return (row?.value as DashboardPayload | undefined) ?? null;
}

export async function cacheNotes(notes: NoteRecord[]): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const tx = db.transaction('notes', 'readwrite');
  await tx.store.clear();
  for (const note of notes) {
    await tx.store.put(note);
  }
  await tx.done;
}

export async function getCachedNotes(): Promise<NoteRecord[]> {
  const db = await getDb();
  if (!db) return [];
  return db.getAll('notes');
}

export async function cacheCards(cards: CardRecord[]): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const tx = db.transaction('cards', 'readwrite');
  for (const card of cards) {
    await tx.store.put(card);
  }
  await tx.done;
}

export async function getCachedDueCards(deckId?: string): Promise<CardRecord[]> {
  const db = await getDb();
  if (!db) return [];
  const all = await db.getAll('cards');
  const now = Date.now();
  return all.filter((c) => {
    if (c.deletedAt) return false;
    if (deckId && deckId !== 'all' && c.deckId !== deckId) return false;
    return new Date(c.due).getTime() <= now;
  });
}

export async function updateCachedCard(card: CardRecord): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('cards', card);
}

export async function cacheGraph(graph: GraphData): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('meta', { key: 'graph', value: graph, updatedAt: new Date().toISOString() });
}

export async function getCachedGraph(): Promise<GraphData | null> {
  const db = await getDb();
  if (!db) return null;
  const row = await db.get('meta', 'graph');
  return (row?.value as GraphData | undefined) ?? null;
}

export async function getOutboxCount(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  return db.count('outbox');
}

export async function getOutboxItems(): Promise<OutboxMutation[]> {
  const db = await getDb();
  if (!db) return [];
  return db.getAllFromIndex('outbox', 'by-created');
}

export async function enqueueMutation(mutation: Omit<OutboxMutation, 'id' | 'createdAt'>): Promise<OutboxMutation> {
  const item: OutboxMutation = {
    ...mutation,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
  const db = await getDb();
  if (db) {
    await db.put('outbox', item);
    const pending = await db.count('outbox');
    emitSyncStatus({
      state: navigator.onLine ? 'syncing' : 'offline',
      pending,
    });
  }
  return item;
}

export async function removeOutboxIds(ids: string[]): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const tx = db.transaction('outbox', 'readwrite');
  for (const id of ids) {
    await tx.store.delete(id);
  }
  await tx.done;
  return db.count('outbox');
}

export async function flushSyncQueue(): Promise<{ synced: number; pending: number; ok: boolean }> {
  if (typeof window === 'undefined') return { synced: 0, pending: 0, ok: true };
  if (!navigator.onLine) {
    const pending = await getOutboxCount();
    emitSyncStatus({ state: 'offline', pending });
    return { synced: 0, pending, ok: false };
  }

  const pendingItems = await getOutboxItems();
  emitSyncStatus({ state: 'syncing', pending: pendingItems.length });

  try {
    const db = await getDb();
    const meta = db ? await db.get('meta', 'lastSyncedAt') : undefined;
    const since = (meta?.value as string | undefined) ?? undefined;

    const reviews = pendingItems.filter((m) => m.entity === 'review').map((m) => m.payload);
    const notes = pendingItems.filter((m) => m.entity === 'note').map((m) => m.payload);
    const cards = pendingItems.filter((m) => m.entity === 'card').map((m) => m.payload);
    const decks = pendingItems.filter((m) => m.entity === 'deck').map((m) => m.payload);

    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ since, reviews, notes, cards, decks }),
    });

    if (!res.ok) {
      throw new Error(`Sync failed with status ${res.status}`);
    }

    const data = await res.json();
    const remaining = await removeOutboxIds(pendingItems.map((m) => m.id));
    const syncedAt = typeof data.serverTime === 'string' ? data.serverTime : new Date().toISOString();

    if (db) {
      await db.put('meta', { key: 'lastSyncedAt', value: syncedAt, updatedAt: syncedAt });
      if (Array.isArray(data.cards) && data.cards.length > 0) {
        const tx = db.transaction('cards', 'readwrite');
        for (const c of data.cards) {
          await tx.store.put(c);
        }
        await tx.done;
      }
      if (Array.isArray(data.notes) && data.notes.length > 0) {
        const tx = db.transaction('notes', 'readwrite');
        for (const n of data.notes) {
          await tx.store.put(n);
        }
        await tx.done;
      }
    }

    emitSyncStatus({ state: remaining > 0 ? 'syncing' : 'synced', pending: remaining, lastSyncedAt: syncedAt });
    return { synced: pendingItems.length, pending: remaining, ok: true };
  } catch (err) {
    const pending = await getOutboxCount();
    emitSyncStatus({
      state: navigator.onLine ? 'error' : 'offline',
      pending,
      message: err instanceof Error ? err.message : 'Sync failed',
    });
    return { synced: 0, pending, ok: false };
  }
}
