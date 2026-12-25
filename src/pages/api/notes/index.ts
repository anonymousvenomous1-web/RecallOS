import type { APIRoute } from 'astro';
import { z } from 'zod';
import { errorResponse, jsonResponse, optionsResponse } from '../../../lib/cors';
import { prisma } from '../../../lib/prisma';
import { DEFAULT_USER_ID } from '../../../lib/seed-data';
import { ensureDefaultUser } from '../../../lib/seed-service';
import { parseTagsJson, stringifyTagsJson } from '../../../lib/wikilinks';
import { rebuildAllNoteLinks, syncNoteLinks } from '../../../lib/notes-service';

const createNoteSchema = z.object({
  deckId: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  content: z.string().max(100_000).optional().default(''),
  tags: z.array(z.string().trim().max(40)).max(20).optional().default([]),
});

export const OPTIONS: APIRoute = () => optionsResponse();

export const GET: APIRoute = async ({ url }) => {
  try {
    const deckId = url.searchParams.get('deckId');
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();

    const notes = await prisma.note.findMany({
      where: {
        userId: DEFAULT_USER_ID,
        deletedAt: null,
        ...(deckId && deckId !== 'all' ? { deckId } : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: q } },
                { content: { contains: q } },
                { tags: { contains: q } },
              ],
            }
          : {}),
      },
      include: {
        deck: { select: { title: true } },
        outgoingLinks: {
          include: { targetNote: { select: { id: true, title: true, deletedAt: true } } },
        },
        incomingLinks: {
          include: { sourceNote: { select: { id: true, title: true, deletedAt: true } } },
        },
        _count: {
          select: { cards: { where: { deletedAt: null } } },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return jsonResponse({
      notes: notes.map((note) => ({
        id: note.id,
        userId: note.userId,
        deckId: note.deckId,
        deckTitle: note.deck.title,
        title: note.title,
        content: note.content,
        tags: parseTagsJson(note.tags),
        createdAt: note.createdAt.toISOString(),
        updatedAt: note.updatedAt.toISOString(),
        deletedAt: null,
        cardCount: note._count.cards,
        outgoingLinks: note.outgoingLinks
          .filter((l) => !l.targetNote.deletedAt)
          .map((l) => ({ targetNoteId: l.targetNote.id, targetTitle: l.targetNote.title })),
        incomingLinks: note.incomingLinks
          .filter((l) => !l.sourceNote.deletedAt)
          .map((l) => ({ sourceNoteId: l.sourceNote.id, sourceTitle: l.sourceNote.title })),
      })),
    });
  } catch (err) {
    console.error('GET /api/notes failed:', err);
    return errorResponse('Failed to load notes', 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = createNoteSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse('Invalid note payload', 400, parsed.error.flatten());
    }

    await ensureDefaultUser();
    const deck = await prisma.deck.findFirst({
      where: { id: parsed.data.deckId, userId: DEFAULT_USER_ID, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!deck) return errorResponse('Target deck not found', 404);

    const note = await prisma.note.create({
      data: {
        userId: DEFAULT_USER_ID,
        deckId: parsed.data.deckId,
        title: parsed.data.title,
        content: parsed.data.content,
        tags: stringifyTagsJson(parsed.data.tags),
      },
    });

    await syncNoteLinks(note.id, note.content, DEFAULT_USER_ID);
    await rebuildAllNoteLinks(DEFAULT_USER_ID);

    return jsonResponse(
      {
        note: {
          ...note,
          deckTitle: deck.title,
          tags: parseTagsJson(note.tags),
          createdAt: note.createdAt.toISOString(),
          updatedAt: note.updatedAt.toISOString(),
          deletedAt: null,
          cardCount: 0,
          outgoingLinks: [],
          incomingLinks: [],
        },
      },
      201
    );
  } catch (err) {
    console.error('POST /api/notes failed:', err);
    return errorResponse('Failed to create note', 500);
  }
};
