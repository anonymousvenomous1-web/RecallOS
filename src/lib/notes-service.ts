import { prisma } from './prisma';
import { DEFAULT_USER_ID } from './seed-data';
import { extractWikilinks, normalizeTitleKey } from './wikilinks';

// Rebuilds outgoing NoteLink rows for a single note from its [[wikilinks]].
export async function syncNoteLinks(
  sourceNoteId: string,
  content: string,
  userId = DEFAULT_USER_ID
): Promise<number> {
  const linkTitles = extractWikilinks(content);
  const allNotes = await prisma.note.findMany({
    where: { userId, deletedAt: null },
    select: { id: true, title: true },
  });

  const byTitle = new Map<string, string>();
  for (const n of allNotes) {
    if (n.id !== sourceNoteId) {
      byTitle.set(normalizeTitleKey(n.title), n.id);
    }
  }

  const targetIds = Array.from(
    new Set(
      linkTitles
        .map((title) => byTitle.get(normalizeTitleKey(title)))
        .filter((id): id is string => Boolean(id))
    )
  );

  await prisma.$transaction(async (tx) => {
    await tx.noteLink.deleteMany({ where: { sourceNoteId } });
    if (targetIds.length > 0) {
      await tx.noteLink.createMany({
        data: targetIds.map((targetNoteId) => ({ sourceNoteId, targetNoteId })),
      });
    }
  });

  return targetIds.length;
}

// Re-indexes all NoteLink edges for a user (used after seeding or title changes).
export async function rebuildAllNoteLinks(userId = DEFAULT_USER_ID): Promise<void> {
  const notes = await prisma.note.findMany({
    where: { userId, deletedAt: null },
    select: { id: true, title: true, content: true },
  });

  const byTitle = new Map<string, string>();
  for (const note of notes) {
    byTitle.set(normalizeTitleKey(note.title), note.id);
  }

  const edges: Array<{ sourceNoteId: string; targetNoteId: string }> = [];
  const seen = new Set<string>();

  for (const note of notes) {
    const targets = extractWikilinks(note.content);
    for (const targetTitle of targets) {
      const targetId = byTitle.get(normalizeTitleKey(targetTitle));
      if (!targetId || targetId === note.id) continue;
      const edgeKey = `${note.id}:${targetId}`;
      if (seen.has(edgeKey)) continue;
      seen.add(edgeKey);
      edges.push({ sourceNoteId: note.id, targetNoteId: targetId });
    }
  }

  const noteIds = notes.map((n) => n.id);
  await prisma.$transaction(async (tx) => {
    if (noteIds.length > 0) {
      await tx.noteLink.deleteMany({ where: { sourceNoteId: { in: noteIds } } });
    }
    if (edges.length > 0) {
      await tx.noteLink.createMany({ data: edges });
    }
  });
}
