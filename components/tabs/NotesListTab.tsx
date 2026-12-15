'use client';

import { useState, useEffect } from 'react';
import { Pin } from 'lucide-react';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ListCard, TableGroup, TitleCell, formatShortDate } from '@/components/ui/list-kit';
import { NOTE_COLORS } from '@/lib/notes/types';
import type { NoteListItem } from '@/lib/notes/types';

/** Pastille de couleur de la note (couleur pleine, lisible dans un tableau) */
const NOTE_DOT: Record<string, string> = {
  gray: 'bg-[#c4c7d4]',
  blue: 'bg-[#0067d6]',
  green: 'bg-[#00c875]',
  yellow: 'bg-[#ffcb00]',
  red: 'bg-[#d1304a]',
  purple: 'bg-[#8e4bd0]',
  pink: 'bg-[#ff5ac4]',
  orange: 'bg-[#fdab3d]',
};

/** « Aujourd'hui », « Hier », « Il y a 3 jours », puis date courte */
function formatUpdated(dateStr: string) {
  const date = new Date(dateStr);
  const days = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (days === 0) return "Aujourd'hui";
  if (days === 1) return 'Hier';
  if (days < 7) return `Il y a ${days} jours`;
  return formatShortDate(dateStr);
}

// ============================================================================
// Component
// ============================================================================

export function NotesListTab() {
  const { openTab } = useTabsStore();
  const [notes, setNotes] = useState<NoteListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadNotes();
  }, []);

  async function loadNotes() {
    setLoading(true);
    try {
      const res = await fetch('/api/notes');
      const data = await res.json();
      setNotes(data.notes || []);
    } catch (error) {
      console.error('Error loading notes:', error);
    } finally {
      setLoading(false);
    }
  }

  const handleCreateNote = () => {
    openTab({
      type: 'new-note',
      path: '/notes/new',
      title: 'Nouvelle note',
    });
  };

  const handleOpenNote = (note: NoteListItem) => {
    openTab({
      type: 'note',
      path: `/notes/${note.id}`,
      title: note.title,
      entityId: note.id,
    });
  };

  // Filter notes by search query
  const filteredNotes = notes.filter((note) => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    return (
      note.title.toLowerCase().includes(query) ||
      note.content?.toLowerCase().includes(query)
    );
  });

  // Separate pinned and unpinned notes
  const pinnedNotes = filteredNotes.filter((n) => n.pinned);
  const unpinnedNotes = filteredNotes.filter((n) => !n.pinned);

  function renderTable(rows: NoteListItem[]) {
    return (
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Note</TableHead>
            <TableHead className="w-28">Liens</TableHead>
            <TableHead className="w-36 text-right">Modifiée</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((note) => {
            const color = note.color in NOTE_COLORS ? note.color : 'gray';
            const preview = note.content?.replace(/\s+/g, ' ').trim().slice(0, 140) || undefined;
            return (
              <TableRow key={note.id} onClick={() => handleOpenNote(note)} className="cursor-pointer">
                <TableCell>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      title={NOTE_COLORS[color].label}
                      className={`h-2.5 w-2.5 flex-none rounded-full ${NOTE_DOT[color] ?? NOTE_DOT.gray}`}
                    />
                    <TitleCell title={note.title || 'Sans titre'} subtitle={preview} />
                    {note.pinned && (
                      <Pin className="h-3.5 w-3.5 flex-none text-muted-foreground" aria-label="Épinglée" />
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  {note.link_count > 0 ? (
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[12px] text-muted-foreground">
                      {note.link_count} lien{note.link_count > 1 ? 's' : ''}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right text-muted-foreground">{formatUpdated(note.updated_at)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Notes</h1>
            {!loading && (
              <p className="text-sm text-muted-foreground">
                {notes.length} note{notes.length > 1 ? 's' : ''}
                {pinnedNotes.length > 0 &&
                  ` · ${pinnedNotes.length} épinglée${pinnedNotes.length > 1 ? 's' : ''}`}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Rechercher dans les notes"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher…"
              className="h-9 w-56 rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground"
            />
            <Button onClick={handleCreateNote}>+ Nouvelle note</Button>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Chargement…</div>
        ) : filteredNotes.length === 0 ? (
          <ListCard className="flex flex-col items-center gap-3 p-8 text-center text-muted-foreground">
            <p>{searchQuery ? 'Aucune note trouvée' : 'Aucune note pour le moment'}</p>
            {!searchQuery && (
              <Button variant="outline" onClick={handleCreateNote}>
                Créer votre première note
              </Button>
            )}
          </ListCard>
        ) : pinnedNotes.length > 0 ? (
          <>
            <TableGroup label="Épinglées" tone="progress" count={pinnedNotes.length}>
              {renderTable(pinnedNotes)}
            </TableGroup>
            {unpinnedNotes.length > 0 && (
              <TableGroup label="Autres notes" tone="draft" count={unpinnedNotes.length}>
                {renderTable(unpinnedNotes)}
              </TableGroup>
            )}
          </>
        ) : (
          <ListCard>{renderTable(unpinnedNotes)}</ListCard>
        )}
      </div>
    </div>
  );
}
