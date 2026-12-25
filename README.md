# RecallOS

Local-first spaced repetition and linked knowledge graph built with **Astro**, **React**, **Tailwind CSS v4**, **Prisma**, **Turso (libSQL)**, and **ts-fsrs**, ready to deploy on **Vercel**.

## Features

- **Dashboard (`/`)**: Daily due queue summary, 30-day retention rate, reviewed-today count, mastered cards count, deck progress bars, and a 90-day consistency heatmap.
- **Spaced Repetition Review (`/review/[deckId]`)**: 3D card flip stage with Markdown, syntax-highlighted code blocks, KaTeX math, FSRS interval previews (`[1] Again`, `[2] Hard`, `[3] Good`, `[4] Easy`), `Space` to flip, `Z` to undo, optimistic IndexedDB persistence, and background sync.
- **Notes & Flashcard Studio (`/notes`)**: Two-column Markdown editor with live formatted preview, `[[wikilink]]` autocomplete that syncs `NoteLink` edges on save, inline "Create card" from selection, and `Q::A` quick-block import.
- **Deck Studio (`/decks/[deckId]`)**: Full CRUD for decks, notes, and flashcards with state filtering (`All`, `Due`, `New`, `Review`).
- **Knowledge Graph (`/graph`)**: 60fps HTML5 Canvas force-directed graph with pan, zoom, drag, hover focus dimming, search highlight, and slide-over node inspector.
- **Global Command Palette (`Cmd+K` / `Ctrl+K`)**: Fuzzy search across decks, notes, cards, and direct actions (`Start due review`, `New note`, `New card`, `Open graph`, `Sync now`).
- **Offline-First Sync (`POST /api/sync`)**: IndexedDB cache and mutation outbox with Last-Write-Wins merging via `updatedAt` and automatic flush on `online`.

## Local Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env`:

   ```bash
   cp .env.example .env
   ```

   Note: `DATABASE_URL="file:./dev.db"` resolves relative to `prisma/schema.prisma`, while `TURSO_DATABASE_URL="file:./prisma/dev.db"` resolves relative to the repository root so Prisma CLI and `@libsql/client` point to the same local SQLite file.

3. Push schema and seed sample data (3 decks, 12 interlinked notes, 24 cards, 90-day review logs):

   ```bash
   npx prisma db push
   npm run db:seed
   ```

4. Start the development server:

   ```bash
   npm run dev
   ```

## Deploying to Turso + Vercel

1. Create a Turso database and token (`turso db create recallos`, `turso db tokens create recallos`).
2. Push the Prisma schema to your Turso database (or apply the generated SQL migration via `turso db shell`).
3. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in Vercel project environment variables.
4. Deploy with Vercel (`@astrojs/vercel` runs SSR pages and `/api/*` endpoints as Vercel Functions).
5. Optionally invoke `POST /api/seed` once to populate the initial curated decks, notes, and flashcards.

## API Routes

- `GET /api/dashboard`
- `GET/POST /api/decks` and `GET/PATCH/DELETE /api/decks/[id]`
- `GET/POST /api/notes` and `GET/PATCH/DELETE /api/notes/[id]`
- `GET/POST /api/cards` and `PATCH/DELETE /api/cards/[id]`
- `GET /api/cards/due?deckId=...`
- `POST /api/review`
- `GET /api/graph`
- `POST /api/sync`
- `POST /api/seed`

All API endpoints return JSON, validate input with Zod, and include CORS headers for future mobile/desktop clients.
# RecallOS
