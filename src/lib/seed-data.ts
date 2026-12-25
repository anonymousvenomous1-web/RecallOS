export const DEFAULT_USER_ID = 'recallos-primary-user';
export const DEFAULT_USER_EMAIL = 'operator@recallos.local';
export const DEFAULT_USER_NAME = 'Local Operator';

export interface SeedDeck {
  id: string;
  title: string;
  description: string;
  color: string;
}

export interface SeedNote {
  id: string;
  deckId: string;
  title: string;
  tags: string[];
  content: string;
}

export interface SeedCard {
  id: string;
  deckId: string;
  noteId: string;
  front: string;
  back: string;
  cardType: 'basic' | 'cloze';
  state: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  elapsedDays: number;
  scheduledDays: number;
  dueOffsetHours: number;
}

export const SEED_DECKS: SeedDeck[] = [
  {
    id: 'deck-distributed-systems',
    title: 'Distributed Systems',
    description: 'Consensus protocols, replication topologies, clock ordering, and failure models.',
    color: '#7A1026',
  },
  {
    id: 'deck-memory-science',
    title: 'Memory & FSRS',
    description: 'Power-law forgetting curves, stability modeling, and retrieval practice.',
    color: '#C9A694',
  },
  {
    id: 'deck-systems-math',
    title: 'Algorithms & Math',
    description: 'Information theory, amortized bounds, probabilistic filters, and graph traversal.',
    color: '#49826B',
  },
];

export const SEED_NOTES: SeedNote[] = [
  {
    id: 'note-raft-consensus',
    deckId: 'deck-distributed-systems',
    title: 'Raft Consensus',
    tags: ['consensus', 'fault-tolerance'],
    content: `# Raft Consensus

Raft decomposes replicated state machine consensus into leader election, log replication, and safety.

A cluster of $2f + 1$ nodes tolerates up to $f$ crash failures by requiring a majority quorum of $f + 1$ votes. Safety relies on [[Logical Clocks]] (terms) to detect stale leaders and on the Log Matching Property.

## Election Invariant
A candidate receives a vote only if its log is at least as up to date as the voter's log, compared by last log term first, then index.

\`\`\`ts
function isLogUpToDate(candTerm: number, candIdx: number, voterTerm: number, voterIdx: number): boolean {
  if (candTerm !== voterTerm) return candTerm > voterTerm;
  return candIdx >= voterIdx;
}
\`\`\`

Compare this single-leader model against [[CAP Theorem]] tradeoffs and [[Write-Ahead Logging]] durability guarantees.

Quorum size for $N$ nodes::$\lfloor N/2 \rfloor + 1$`,
  },
  {
    id: 'note-cap-theorem',
    deckId: 'deck-distributed-systems',
    title: 'CAP Theorem',
    tags: ['theory', 'tradeoffs'],
    content: `# CAP Theorem

During a network partition ($P$), a distributed data store must choose between linearizable consistency ($C$) and total availability ($A$).

Because partitions cannot be ruled out on asynchronous networks, the real design choice is CP vs AP when a link drops. See [[Raft Consensus]] for a CP protocol and [[Vector Clocks]] for causal AP conflict detection.

## Latency Angle (PACELC)
Even without a partition ($E$), systems trade latency ($L$) against consistency ($C$). Synchronous quorum replication adds at least one RTT before acknowledging a write.`,
  },
  {
    id: 'note-logical-clocks',
    deckId: 'deck-distributed-systems',
    title: 'Logical Clocks',
    tags: ['time', 'ordering'],
    content: `# Logical Clocks

Physical wall clocks drift due to quartz skew and NTP jumps. Lamport timestamps assign a scalar integer $L(e)$ to each event so that if $a \to b$, then $L(a) < L(b)$.

The converse fails: $L(a) < L(b)$ does not prove causal order. For exact concurrency detection, systems extend the scalar into [[Vector Clocks]].

Used directly inside [[Raft Consensus]] terms to fence stale leaders.`,
  },
  {
    id: 'note-vector-clocks',
    deckId: 'deck-distributed-systems',
    title: 'Vector Clocks',
    tags: ['time', 'causality'],
    content: `# Vector Clocks

Each node $i$ maintains a vector $V$ of length $N$, where $V[j]$ counts events observed from node $j$.

Unlike [[Logical Clocks]], vector clocks satisfy a biconditional:

$$a \to b \iff V(a) < V(b)$$

If neither $V(a) \le V(b)$ nor $V(b) \le V(a)$, the events are concurrent and require merge resolution under [[CAP Theorem]] AP designs.`,
  },
  {
    id: 'note-wal',
    deckId: 'deck-distributed-systems',
    title: 'Write-Ahead Logging',
    tags: ['storage', 'durability'],
    content: `# Write-Ahead Logging

Before mutating in-place database pages, append the state transition sequentially to disk and call \`fsync\`. Sequential appends avoid random seek overhead and allow deterministic crash recovery.

[[Raft Consensus]] replicates log entries before applying them to its state machine, and [[LSM Trees]] pair a write-ahead log with an in-memory memtable so recent writes survive power loss.

Rule::Flush the WAL record to stable storage before acknowledging or overwriting heap pages.`,
  },
  {
    id: 'note-lsm-trees',
    deckId: 'deck-distributed-systems',
    title: 'LSM Trees',
    tags: ['storage', 'indexing'],
    content: `# LSM Trees

Log-Structured Merge-trees turn random writes into sequential writes by buffering mutations in a memtable backed by [[Write-Ahead Logging]].

When full, the memtable flushes as an immutable SSTable. Reads check levels newest to oldest, accelerated by [[Bloom Filters]] to skip SSTables guaranteed not to contain a key.

Background compaction merges SSTables, reclaiming tombstones and trading write amplification against read amplification.`,
  },
  {
    id: 'note-fsrs-model',
    deckId: 'deck-memory-science',
    title: 'FSRS DSR Model',
    tags: ['fsrs', 'memory'],
    content: `# FSRS DSR Model

Free Spaced Repetition Scheduler models memory state with three variables: Difficulty ($D \in [1, 10]$), Stability ($S$, days until recall drops to 90%), and Retrievability ($R$).

$$R(t, S) = \left(1 + \text{FACTOR} \cdot \frac{t}{S}\right)^{\text{DECAY}}$$

With the v4.5 power-law curve, $\text{DECAY} = -0.5$ and $\text{FACTOR} = 19/81$. This replaces exponential assumptions in [[Forgetting Curve]] math and powers [[Desired Retention]] interval calculation.

Read alongside [[Spacing Effect]] to understand why longer pre-recall intervals amplify stability growth.`,
  },
  {
    id: 'note-forgetting-curve',
    deckId: 'deck-memory-science',
    title: 'Forgetting Curve',
    tags: ['memory', 'psychology'],
    content: `# Forgetting Curve

Empirical recall decays more closely to a power law than a pure exponential. Early drops happen quickly, while older memories decay with a flatter tail.

[[FSRS DSR Model]] captures this tail by adjusting stability $S$ based on prior retrievability at the moment of review. Reviewing right before forgetting yields higher stability gain per minute than cramming.`,
  },
  {
    id: 'note-desired-retention',
    deckId: 'deck-memory-science',
    title: 'Desired Retention',
    tags: ['fsrs', 'scheduling'],
    content: `# Desired Retention

Target recall probability $r$ controls the trade-off between workload and retention. Setting $r = 0.90$ is the default balance in [[FSRS DSR Model]].

Pushing $r$ from $0.90$ to $0.97$ shortens every interval dramatically, multiplying daily review volume for a modest recall gain. Dropping $r$ to $0.82$ frees capacity for new material during heavy acquisition phases.`,
  },
  {
    id: 'note-spacing-effect',
    deckId: 'deck-memory-science',
    title: 'Spacing Effect',
    tags: ['memory', 'learning'],
    content: `# Spacing Effect

Distributed practice produces stronger long-term recall than massed repetition with the same total study time.

The [[FSRS DSR Model]] quantifies this as the "retrievability gain": successfully recalling a card at lower $R$ (harder retrieval) increases stability $S$ substantially more than recalling it immediately when $R \approx 1$.`,
  },
  {
    id: 'note-bloom-filters',
    deckId: 'deck-systems-math',
    title: 'Bloom Filters',
    tags: ['probabilistic', 'data-structures'],
    content: `# Bloom Filters

A Bloom filter is a compact bit array of length $m$ with $k$ independent hash functions. It answers membership queries with zero false negatives and tunable false positives.

Optimal hash count for $n$ inserted elements:

$$k = \frac{m}{n} \ln 2$$

False positive probability approximates $(1 - e^{-kn/m})^k$. Used inside [[LSM Trees]] to avoid unnecessary disk reads on missing keys.

Related: [[Amortized Analysis]] bounds the resizing cost when dynamic structures replace fixed bit arrays.`,
  },
  {
    id: 'note-amortized-analysis',
    deckId: 'deck-systems-math',
    title: 'Amortized Analysis',
    tags: ['algorithms', 'complexity'],
    content: `# Amortized Analysis

Amortized analysis bounds the average cost per operation over a worst-case sequence of $n$ operations, without relying on probability.

Three standard methods: aggregate analysis, accounting (banker's method), and the potential method $\hat{c}_i = c_i + \Phi(D_i) - \Phi(D_{i-1})$.

A dynamic array that doubles capacity on overflow achieves $O(1)$ amortized append even though individual resizes copy $O(n)$ items. Compare with probabilistic guarantees in [[Bloom Filters]].`,
  },
];

export const SEED_CARDS: SeedCard[] = [
  {
    id: 'card-raft-1',
    deckId: 'deck-distributed-systems',
    noteId: 'note-raft-consensus',
    front: 'What minimum quorum does a Raft cluster of $2f + 1$ nodes need to commit an entry?',
    back: '$f + 1$ nodes. Any two majorities intersect in at least one node, guaranteeing the latest committed entry is visible.',
    cardType: 'basic',
    state: 2,
    stability: 14.2,
    difficulty: 4.8,
    reps: 5,
    lapses: 0,
    elapsedDays: 6,
    scheduledDays: 14,
    dueOffsetHours: -6,
  },
  {
    id: 'card-raft-2',
    deckId: 'deck-distributed-systems',
    noteId: 'note-raft-consensus',
    front: 'How does Raft decide if a candidate log is at least as up to date as a voter log?',
    back: 'Compare the term of the last entry first. Higher term wins; if terms tie, the longer log index wins.',
    cardType: 'basic',
    state: 0,
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    dueOffsetHours: -2,
  },
  {
    id: 'card-cap-1',
    deckId: 'deck-distributed-systems',
    noteId: 'note-cap-theorem',
    front: 'Under PACELC, what trade-off remains even when there is no network partition?',
    back: 'Latency vs. Consistency ($L$ vs. $C$). Synchronous replication increases write latency to keep replicas linearizable.',
    cardType: 'basic',
    state: 1,
    stability: 2.1,
    difficulty: 5.5,
    reps: 2,
    lapses: 1,
    elapsedDays: 1,
    scheduledDays: 1,
    dueOffsetHours: -1,
  },
  {
    id: 'card-cap-2',
    deckId: 'deck-distributed-systems',
    noteId: 'note-cap-theorem',
    front: 'Why is "pick any two of C, A, P" considered misleading?',
    back: 'Partitions ($P$) occur inevitably in distributed networks. The real choice is CP or AP when a partition happens.',
    cardType: 'basic',
    state: 2,
    stability: 28.4,
    difficulty: 3.9,
    reps: 6,
    lapses: 0,
    elapsedDays: 12,
    scheduledDays: 28,
    dueOffsetHours: 140,
  },
  {
    id: 'card-clock-1',
    deckId: 'deck-distributed-systems',
    noteId: 'note-logical-clocks',
    front: 'Does Lamport timestamp ordering $L(a) < L(b)$ imply event $a$ causally preceded $b$?',
    back: 'No. Lamport clocks satisfy $a \\to b \\implies L(a) < L(b)$, not the converse. Concurrent events can have ordered timestamps.',
    cardType: 'basic',
    state: 2,
    stability: 9.5,
    difficulty: 5.2,
    reps: 4,
    lapses: 0,
    elapsedDays: 8,
    scheduledDays: 10,
    dueOffsetHours: -4,
  },
  {
    id: 'card-vec-1',
    deckId: 'deck-distributed-systems',
    noteId: 'note-vector-clocks',
    front: 'When are two events $a$ and $b$ concurrent under vector clocks $V(a)$ and $V(b)$?',
    back: 'When neither $V(a) \\le V(b)$ nor $V(b) \\le V(a)$ component-wise (each vector has at least one strictly larger entry).',
    cardType: 'basic',
    state: 0,
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    dueOffsetHours: -3,
  },
  {
    id: 'card-wal-1',
    deckId: 'deck-distributed-systems',
    noteId: 'note-wal',
    front: 'What core invariant makes a Write-Ahead Log crash-safe?',
    back: 'Log records describing a change must be flushed to stable storage (`fsync`) before the corresponding dirty page overwrites disk.',
    cardType: 'basic',
    state: 2,
    stability: 34.0,
    difficulty: 3.4,
    reps: 7,
    lapses: 0,
    elapsedDays: 14,
    scheduledDays: 34,
    dueOffsetHours: 240,
  },
  {
    id: 'card-lsm-1',
    deckId: 'deck-distributed-systems',
    noteId: 'note-lsm-trees',
    front: 'Name the two structures an LSM-tree writes to on every incoming mutation.',
    back: 'An append-only Write-Ahead Log on disk (durability) and a sorted in-memory memtable (fast recent reads).',
    cardType: 'basic',
    state: 1,
    stability: 1.8,
    difficulty: 5.9,
    reps: 2,
    lapses: 0,
    elapsedDays: 1,
    scheduledDays: 2,
    dueOffsetHours: -1,
  },
  {
    id: 'card-lsm-2',
    deckId: 'deck-distributed-systems',
    noteId: 'note-lsm-trees',
    front: 'How do LSM-trees delete a key when SSTables are immutable?',
    back: 'By appending a tombstone marker; background compaction later removes both the tombstone and older shadowed entries.',
    cardType: 'basic',
    state: 2,
    stability: 22.7,
    difficulty: 4.1,
    reps: 5,
    lapses: 0,
    elapsedDays: 10,
    scheduledDays: 23,
    dueOffsetHours: 96,
  },
  {
    id: 'card-fsrs-1',
    deckId: 'deck-memory-science',
    noteId: 'note-fsrs-model',
    front: 'What does Stability ($S$) represent in the FSRS DSR memory model?',
    back: 'The interval in days required for retrievability $R$ to decay from 100% down to 90%.',
    cardType: 'basic',
    state: 2,
    stability: 19.6,
    difficulty: 4.0,
    reps: 5,
    lapses: 0,
    elapsedDays: 9,
    scheduledDays: 20,
    dueOffsetHours: -5,
  },
  {
    id: 'card-fsrs-2',
    deckId: 'deck-memory-science',
    noteId: 'note-fsrs-model',
    front: 'Write the FSRS v4.5 power-law retrievability formula.',
    back: '$$R(t, S) = \\left(1 + \\frac{19}{81} \\cdot \\frac{t}{S}\\right)^{-0.5}$$',
    cardType: 'basic',
    state: 0,
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    dueOffsetHours: -2,
  },
  {
    id: 'card-fsrs-3',
    deckId: 'deck-memory-science',
    noteId: 'note-fsrs-model',
    front: 'Name the three components of the DSR memory model.',
    back: 'Difficulty ($D$), Stability ($S$), and Retrievability ($R$).',
    cardType: 'basic',
    state: 2,
    stability: 42.3,
    difficulty: 2.8,
    reps: 8,
    lapses: 0,
    elapsedDays: 20,
    scheduledDays: 42,
    dueOffsetHours: 360,
  },
  {
    id: 'card-forget-1',
    deckId: 'deck-memory-science',
    noteId: 'note-forgetting-curve',
    front: 'Why does a power-law forgetting curve fit human recall better than an exponential curve?',
    back: 'Real memory decays rapidly at first, then flattens into a heavier tail where older consolidated traces persist longer.',
    cardType: 'basic',
    state: 1,
    stability: 3.4,
    difficulty: 4.9,
    reps: 2,
    lapses: 0,
    elapsedDays: 2,
    scheduledDays: 3,
    dueOffsetHours: -1,
  },
  {
    id: 'card-forget-2',
    deckId: 'deck-memory-science',
    noteId: 'note-forgetting-curve',
    front: 'What happens to stability growth when you successfully recall a card with low $R$?',
    back: 'Stability increases more sharply than recalling at $R \\approx 1$, because desirable difficulty reinforces retrieval cues.',
    cardType: 'basic',
    state: 2,
    stability: 16.0,
    difficulty: 4.4,
    reps: 4,
    lapses: 0,
    elapsedDays: 10,
    scheduledDays: 16,
    dueOffsetHours: -2,
  },
  {
    id: 'card-ret-1',
    deckId: 'deck-memory-science',
    noteId: 'note-desired-retention',
    front: 'What is the practical cost of raising FSRS desired retention from `0.90` to `0.97`?',
    back: 'Review intervals collapse dramatically, multiplying daily review volume for a small marginal recall gain.',
    cardType: 'basic',
    state: 2,
    stability: 24.5,
    difficulty: 3.7,
    reps: 6,
    lapses: 0,
    elapsedDays: 12,
    scheduledDays: 25,
    dueOffsetHours: 168,
  },
  {
    id: 'card-space-1',
    deckId: 'deck-memory-science',
    noteId: 'note-spacing-effect',
    front: 'Define the spacing effect in one sentence.',
    back: 'Long-term retention improves when practice sessions are distributed across increasing intervals rather than massed together.',
    cardType: 'basic',
    state: 2,
    stability: 36.8,
    difficulty: 3.1,
    reps: 7,
    lapses: 0,
    elapsedDays: 18,
    scheduledDays: 37,
    dueOffsetHours: 320,
  },
  {
    id: 'card-bloom-1',
    deckId: 'deck-systems-math',
    noteId: 'note-bloom-filters',
    front: 'Can a standard Bloom filter produce a false negative?',
    back: 'No. If any of the $k$ hashed bit positions is `0`, the element was definitely never inserted.',
    cardType: 'basic',
    state: 2,
    stability: 31.2,
    difficulty: 3.3,
    reps: 6,
    lapses: 0,
    elapsedDays: 15,
    scheduledDays: 31,
    dueOffsetHours: 210,
  },
  {
    id: 'card-bloom-2',
    deckId: 'deck-systems-math',
    noteId: 'note-bloom-filters',
    front: 'What is the optimal number of hash functions $k$ for a Bloom filter with $m$ bits and $n$ elements?',
    back: '$$k = \\frac{m}{n} \\ln 2 \\approx 0.693 \\frac{m}{n}$$',
    cardType: 'basic',
    state: 0,
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    dueOffsetHours: -4,
  },
  {
    id: 'card-bloom-3',
    deckId: 'deck-systems-math',
    noteId: 'note-bloom-filters',
    front: 'Why can you not simply delete an element from a classic Bloom filter?',
    back: 'Clearing a bit to `0` may unset positions shared by other keys, introducing false negatives. Use a Counting Bloom filter instead.',
    cardType: 'basic',
    state: 1,
    stability: 2.6,
    difficulty: 5.1,
    reps: 2,
    lapses: 0,
    elapsedDays: 1,
    scheduledDays: 3,
    dueOffsetHours: -1,
  },
  {
    id: 'card-amort-1',
    deckId: 'deck-systems-math',
    noteId: 'note-amortized-analysis',
    front: 'Write the potential method formula for amortized cost $\\hat{c}_i$.',
    back: '$$\\hat{c}_i = c_i + \\Phi(D_i) - \\Phi(D_{i-1})$$ where $\\Phi(D_0) = 0$ and $\\Phi(D_i) \\ge 0$.',
    cardType: 'basic',
    state: 2,
    stability: 11.4,
    difficulty: 6.1,
    reps: 4,
    lapses: 1,
    elapsedDays: 9,
    scheduledDays: 11,
    dueOffsetHours: -3,
  },
  {
    id: 'card-amort-2',
    deckId: 'deck-systems-math',
    noteId: 'note-amortized-analysis',
    front: 'Why is dynamic array append $O(1)$ amortized when growing by a constant factor like $2\\times$?',
    back: 'The geometric sum of resize copies across $n$ inserts is bounded by $2n$, giving total work $O(n)$ over $n$ operations.',
    cardType: 'basic',
    state: 2,
    stability: 27.9,
    difficulty: 4.0,
    reps: 6,
    lapses: 0,
    elapsedDays: 14,
    scheduledDays: 28,
    dueOffsetHours: 192,
  },
  {
    id: 'card-amort-3',
    deckId: 'deck-systems-math',
    noteId: 'note-amortized-analysis',
    front: 'How does amortized analysis differ from average-case complexity?',
    back: 'Amortized analysis guarantees a worst-case bound over any sequence of operations with zero probabilistic input assumptions.',
    cardType: 'basic',
    state: 0,
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    dueOffsetHours: -1,
  },
  {
    id: 'card-raft-3',
    deckId: 'deck-distributed-systems',
    noteId: 'note-raft-consensus',
    front: 'State the Raft Log Matching Property.',
    back: 'If two logs contain an entry with the same index and term, then the logs are identical in all entries up through that index.',
    cardType: 'basic',
    state: 1,
    stability: 2.0,
    difficulty: 5.4,
    reps: 1,
    lapses: 0,
    elapsedDays: 0,
    scheduledDays: 2,
    dueOffsetHours: -2,
  },
  {
    id: 'card-fsrs-4',
    deckId: 'deck-memory-science',
    noteId: 'note-spacing-effect',
    front: 'Which FSRS rating resets a review card into relearning and increments `lapses`?',
    back: '`Again` (rating `1`). It drops stability significantly and schedules a short relearning interval.',
    cardType: 'basic',
    state: 2,
    stability: 21.0,
    difficulty: 3.5,
    reps: 5,
    lapses: 0,
    elapsedDays: 10,
    scheduledDays: 21,
    dueOffsetHours: 120,
  },
];
