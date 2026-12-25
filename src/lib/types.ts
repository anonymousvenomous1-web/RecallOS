export interface DeckSummary {
  id: string;
  userId: string;
  title: string;
  description: string;
  color: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  counts: {
    total: number;
    new: number;
    learning: number;
    review: number;
    mastered: number;
    due: number;
    notes: number;
  };
}

export interface NoteRecord {
  id: string;
  userId: string;
  deckId: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deckTitle?: string;
  outgoingLinks?: Array<{ targetNoteId: string; targetTitle: string }>;
  incomingLinks?: Array<{ sourceNoteId: string; sourceTitle: string }>;
  cardCount?: number;
}

export interface CardRecord {
  id: string;
  userId: string;
  deckId: string;
  noteId: string | null;
  front: string;
  back: string;
  cardType: 'basic' | 'cloze';
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: number;
  lastReview: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deckTitle?: string;
  noteTitle?: string | null;
}

export interface ReviewSchedulePreview {
  rating: 1 | 2 | 3 | 4;
  label: 'Again' | 'Hard' | 'Good' | 'Easy';
  due: string;
  intervalLabel: string;
  scheduledDays: number;
}

export interface ReviewLogRecord {
  id: string;
  cardId: string;
  userId: string;
  rating: number;
  state: number;
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reviewedAt: string;
  devicePlatform: string;
}

export interface GraphNode {
  id: string;
  title: string;
  deckId: string;
  deckTitle: string;
  excerpt: string;
  tags: string[];
  cardCount: number;
  masteredCount: number;
  dueCount: number;
  masteryRatio: number;
  linkDegree: number;
}

export interface GraphEdge {
  source: string;
  target: string;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface HeatmapDay {
  date: string;
  count: number;
}

export interface DashboardPayload {
  dueTotal: number;
  estimatedMinutes: number;
  retentionRate: number | null;
  reviewedToday: number;
  masteredCards: number;
  totalCards: number;
  streakDays: number;
  decks: DeckSummary[];
  heatmap: HeatmapDay[];
  lastSyncedAt: string;
}

export type SyncEntity = 'deck' | 'note' | 'card' | 'review';

export interface OutboxMutation {
  id: string;
  entity: SyncEntity;
  action: 'upsert' | 'delete' | 'review';
  payload: Record<string, unknown>;
  createdAt: string;
}
