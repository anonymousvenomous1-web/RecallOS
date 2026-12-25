import type { APIRoute } from 'astro';
import { z } from 'zod';
import { errorResponse, jsonResponse, optionsResponse } from '../../../lib/cors';
import { prisma } from '../../../lib/prisma';
import { DEFAULT_USER_ID } from '../../../lib/seed-data';
import { parseTagsJson, stringifyTagsJson } from '../../../lib/wikilinks';
import { rebuildAllNoteLinks, syncNoteLinks } from '../../../lib/notes-service';

const updateNoteSchema = z.object({
  deckId: z.string().min(1).optional(),
  title: z.string().trim().min(1).max(160).optional(),
  content: z.string().max(100_000).optional(),
  tags: z.array(z.string().trim().max(40)).max(20).optional(),
});

export const OPTIONS: APIRoute = () => optionsResponse();

export const GET: APIRoute = async ({ params }) => {
  try {
    const id = params.id;
    if (!id) return errorResponse('Note ID is required', 400);

    const note = await prisma.note.findFirst({
      where: { id, userId: DEFAULT_USER_ID, deletedAt: null },
      include: {
        deck: { select: { title: true } },
        cards: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
        outgoingLinks: {
          include: { targetNote: { select: { id: true, title: true, deletedAt: true } } },
        },
        incomingLinks: {
          include: { sourceNote: { select: { id: true, title: true, deletedAt: true } } },
        },
      },
    });
    if (!note) return errorResponse('Note not found', 404);

    return jsonResponse({
      note: {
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
        cardCount: note.cards.length,
        outgoingLinks: note.outgoingLinks
          .filter((l) => !l.targetNote.deletedAt)
          .map((l) => ({ targetNoteId: l.targetNote.id, targetTitle: l.targetNote.title })),
        incomingLinks: note.incomingLinks
          .filter((l) => !l.sourceNote.deletedAt)
          .map((l) => ({ sourceNoteId: l.sourceNote.id, sourceTitle: l.sourceNote.title })),
      },
      cards: note.cards.map((c) => ({
        ...c,
        due: c.due.toISOString(),
        lastReview: c.lastReview ? c.lastReview.toISOString() : null,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        deletedAt: null,
      })),
    });
  } catch (err) {
    console.error('GET /api/notes/[id] failed:', err);
    return errorResponse('Failed to load note', 500);
  }
};

export const PATCH: APIRoute = async ({ params, request }) => {
  try {
    const id = params.id;
    if (!id) return errorResponse('Note ID is required', 400);

    const body = await request.json();
    const parsed = updateNoteSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse('Invalid note update payload', 400, parsed.error.flatten());
    }

    const existing = await prisma.note.findFirst({
      where: { id, userId: DEFAULT_USER_ID, deletedAt: null },
    });
    if (!existing) return errorResponse('Note not found', 404);

    const data: Record<string, unknown> = {};
    if (parsed.data.deckId !== undefined) data.deckId = parsed.data.deckId;
    if (parsed.data.title !== undefined) data.title = parsed.data.title;
    if (parsed.data.content !== undefined) data.content = parsed.data.content;
    if (parsed.data.tags !== undefined) data.tags = stringifyTagsJson(parsed.data.tags);

    const updated = await prisma.note.update({
      where: { id },
      data,
      include: { deck: { select: { title: true } } },
    });

    const titleChanged = parsed.data.title !== undefined && parsed.data.title !== existing.title;
    if (titleChanged) {
      await rebuildAllNoteLinks(DEFAULT_USER_ID);
    } else if (parsed.data.content !== undefined) {
      await syncNoteLinks(updated.id, updated.content, DEFAULT_USER_ID);
    }

    const links = await prisma.note.findFirst({
      where: { id: updated.id },
      include: {
        outgoingLinks: {
          include: { targetNote: { select: { id: true, title: true, deletedAt: true } } },
        },
        incomingLinks: {
          include: { sourceNote: { select: { id: true, title: true, deletedAt: true } } },
        },
        _count: { select: { cards: { where: { deletedAt: null } } } },
      },
    });

    return jsonResponse({
      note: {
        id: updated.id,
        userId: updated.userId,
        deckId: updated.deckId,
        deckTitle: updated.deck.title,
        title: updated.title,
        content: updated.content,
        tags: parseTagsJson(updated.tags),
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
        deletedAt: null,
        cardCount: links?._count.cards ?? 0,
        outgoingLinks: (links?.outgoingLinks ?? [])
          .filter((l) => !l.targetNote.deletedAt)
          .map((l) => ({ targetNoteId: l.targetNote.id, targetTitle: l.targetNote.title })),
        incomingLinks: (links?.incomingLinks ?? [])
          .filter((l) => !l.sourceNote.deletedAt)
          .map((l) => ({ sourceNoteId: l.sourceNote.id, sourceTitle: l.sourceNote.title })),
      },
    });
  } catch (err) {
    console.error('PATCH /api/notes/[id] failed:', err);
    return errorResponse('Failed to update note', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const id = params.id;
    if (!id) return errorResponse('Note ID is required', 400);

    const existing = await prisma.note.findFirst({
      where: { id, userId: DEFAULT_USER_ID, deletedAt: null },
    });
    if (!existing) return errorResponse('Note not found', 404);

    await prisma.$transaction([
      prisma.note.update({ where: { id }, data: { deletedAt: new Date() } }),
      prisma.noteLink.deleteMany({
        where: { OR: [{ sourceNoteId: id }, { targetNoteId: id }] },
      }),
    ]);

    return jsonResponse({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/notes/[id] failed:', err);
    return errorResponse('Failed to delete note', 500);
  }
};
