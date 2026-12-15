'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Trash2, Mail, Phone } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { useRefreshTrigger } from '@/lib/hooks/useRefreshTrigger';
import { useBulkSelection } from '@/lib/hooks/useBulkSelection';
import { Button } from '@/components/ui';
import { Checkbox } from '@/components/ui/Checkbox';
import { BulkActionBar } from '@/components/ui/BulkActionBar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import {
  GroupToggle,
  InitialsAvatar,
  ListCard,
  NameAvatar,
  RoleTags,
  TableGroup,
  TitleCell,
  useGroupedView,
  type ContactRoles,
} from '@/components/ui/list-kit';

interface ClientLink extends ContactRoles {
  id: string;
  role: string | null;
  preferred_channel: 'email' | 'phone' | null;
  client: { id: string; nom: string }[] | { id: string; nom: string } | null;
}

interface Contact {
  id: string;
  civilite: 'M.' | 'Mme' | 'Mlle' | null;
  prenom: string | null;
  nom: string;
  email: string | null;
  telephone: string | null;
  client_links: ClientLink[];
}

/** One row of the table: a contact, seen through one of its clients (or none) */
interface Row {
  contact: Contact;
  link: ClientLink | null;
  /** Other clients of the contact, in the flat view */
  otherClients: number;
}

function formatContactName(contact: Contact): string {
  return [contact.civilite, contact.prenom, contact.nom].filter(Boolean).join(' ');
}

function plainName(contact: Contact): string {
  return [contact.prenom, contact.nom].filter(Boolean).join(' ');
}

function clientOf(link: ClientLink | null): { id: string; nom: string } | null {
  if (!link?.client) return null;
  return Array.isArray(link.client) ? link.client[0] ?? null : link.client;
}

function linksOf(contact: Contact): ClientLink[] {
  return Array.isArray(contact.client_links) ? contact.client_links : contact.client_links ? [contact.client_links] : [];
}

/** Roles across every client of the contact, for the flat view */
function mergedRoles(links: ClientLink[]): ContactRoles {
  return {
    is_primary: links.some((l) => l.is_primary),
    handles_ops: links.some((l) => l.handles_ops),
    handles_billing: links.some((l) => l.handles_billing),
    handles_commercial: links.some((l) => l.handles_commercial),
    handles_management: links.some((l) => l.handles_management),
  };
}

export function ContactsListTab() {
  const { openTab } = useTabsStore();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [grouped, setGrouped] = useGroupedView('contacts-grouped');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const bulk = useBulkSelection({
    items: contacts,
    getItemId: (c) => c.id,
  });

  const fetchContacts = useCallback(async () => {
    const supabase = createClient();

    const { data } = await supabase
      .from('contacts')
      .select(`
        id,
        civilite,
        prenom,
        nom,
        email,
        telephone,
        client_links:client_contacts(
          id,
          role,
          preferred_channel,
          is_primary,
          handles_ops,
          handles_billing,
          handles_commercial,
          handles_management,
          client:clients(id, nom)
        )
      `)
      .is('deleted_at', null)
      .order('nom');

    if (data) {
      setContacts(data as Contact[]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  useRefreshTrigger('contacts', fetchContacts);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) => {
      const haystack = [
        formatContactName(c),
        c.email,
        c.telephone,
        ...linksOf(c).flatMap((l) => [clientOf(l)?.nom, l.role]),
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [contacts, search]);

  /** Groups by client (a contact of several clients appears in each), unlinked contacts last */
  const groups = useMemo(() => {
    const byClient = new Map<string, { nom: string; rows: Row[] }>();
    const unlinked: Row[] = [];
    for (const contact of filtered) {
      const links = linksOf(contact);
      if (links.length === 0) unlinked.push({ contact, link: null, otherClients: 0 });
      for (const link of links) {
        const client = clientOf(link);
        if (!client) continue;
        const group = byClient.get(client.id) ?? { nom: client.nom, rows: [] };
        group.rows.push({ contact, link, otherClients: 0 });
        byClient.set(client.id, group);
      }
    }
    const list = [...byClient.entries()]
      .map(([id, g]) => ({
        id,
        nom: g.nom,
        // Main contact first
        rows: g.rows.sort((a, b) => Number(!!b.link?.is_primary) - Number(!!a.link?.is_primary)),
      }))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    return { list, unlinked };
  }, [filtered]);

  const flatRows: Row[] = useMemo(
    () =>
      filtered.map((contact) => {
        const links = linksOf(contact);
        const main = links.find((l) => l.is_primary) ?? links[0] ?? null;
        return { contact, link: main, otherClients: Math.max(0, links.length - 1) };
      }),
    [filtered]
  );

  const openContact = (contact: Contact, permanent: boolean) => {
    openTab(
      {
        type: 'contact',
        path: `/contacts/${contact.id}`,
        title: formatContactName(contact),
        entityId: contact.id,
      },
      permanent
    );
  };

  const handleRowClick = (e: React.MouseEvent, contact: Contact) => {
    if (bulk.isSelectionMode) {
      bulk.toggleItem(contact.id);
      return;
    }
    openContact(contact, e.ctrlKey || e.metaKey);
  };

  const handleNewContact = () => {
    openTab({ type: 'new-contact', path: '/contacts/new', title: 'Nouveau contact' }, true);
  };

  const handleBulkDelete = async () => {
    setIsDeleting(true);
    try {
      const response = await fetch('/api/contacts/bulk', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(bulk.selectedIds) }),
      });

      if (response.ok) {
        bulk.exitSelectionMode();
        fetchContacts();
      }
    } catch (error) {
      console.error('Bulk delete error:', error);
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  function renderTable(rows: Row[], flat: boolean) {
    return (
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {bulk.isSelectionMode && <TableHead className="w-10" />}
            <TableHead>Contact</TableHead>
            {flat && <TableHead className="w-[22%]">Client</TableHead>}
            <TableHead className="w-[26%]">Rôles</TableHead>
            <TableHead className="w-[24%]">Coordonnées</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ contact, link, otherClients }) => {
            const links = linksOf(contact);
            const client = clientOf(link);
            const roles = flat ? mergedRoles(links) : link ?? {};
            const preferred = link?.preferred_channel;
            return (
              <TableRow
                key={`${contact.id}-${link?.id ?? 'none'}`}
                onClick={(e) => handleRowClick(e, contact)}
                onDoubleClick={() => !bulk.isSelectionMode && openContact(contact, true)}
                className="cursor-pointer"
              >
                {bulk.isSelectionMode && (
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox checked={bulk.isSelected(contact.id)} onCheckedChange={() => bulk.toggleItem(contact.id)} />
                  </TableCell>
                )}
                <TableCell>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <InitialsAvatar name={plainName(contact)} />
                    <TitleCell
                      title={formatContactName(contact)}
                      subtitle={link?.role || (links.length === 0 ? 'Rattaché à aucun client' : undefined)}
                    />
                  </div>
                </TableCell>
                {flat && (
                  <TableCell>
                    {client ? (
                      <div className="flex min-w-0 items-center gap-2">
                        <NameAvatar name={client.nom} className="min-w-0" />
                        {otherClients > 0 && (
                          <span className="flex-none rounded-md bg-muted px-1.5 py-0.5 text-[12px] text-muted-foreground">
                            +{otherClients}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                )}
                <TableCell>
                  <RoleTags roles={roles} />
                </TableCell>
                <TableCell>
                  <div className="flex min-w-0 flex-col gap-0.5 text-[13px]">
                    {contact.email && (
                      <span className={`flex min-w-0 items-center gap-1.5 ${preferred === 'email' ? 'text-foreground' : 'text-muted-foreground'}`}>
                        <Mail className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                        <span className="truncate" title={contact.email}>{contact.email}</span>
                      </span>
                    )}
                    {contact.telephone && (
                      <span className={`flex items-center gap-1.5 ${preferred === 'phone' ? 'text-foreground' : 'text-muted-foreground'}`}>
                        <Phone className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                        <span className="tabular-nums">{contact.telephone}</span>
                      </span>
                    )}
                    {!contact.email && !contact.telephone && <span className="text-muted-foreground">—</span>}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  }

  const clientCount = groups.list.length;

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Contacts</h1>
            {!loading && (
              <p className="text-sm text-muted-foreground">
                {contacts.length} contact{contacts.length > 1 ? 's' : ''} · {clientCount} client{clientCount > 1 ? 's' : ''}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Rechercher un contact"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher…"
              className="h-9 w-56 rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground"
            />
            <GroupToggle grouped={grouped} onChange={setGrouped} groupedLabel="Par client" />
            {contacts.length > 0 && (
              <Button variant={bulk.isSelectionMode ? 'outline' : 'secondary'} onClick={bulk.toggleSelectionMode}>
                {bulk.isSelectionMode ? 'Annuler' : 'Sélectionner'}
              </Button>
            )}
            {!bulk.isSelectionMode && <Button onClick={handleNewContact}>+ Nouveau contact</Button>}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Chargement…</div>
        ) : contacts.length === 0 ? (
          <ListCard className="flex flex-col items-center gap-4 p-8 text-center text-muted-foreground">
            <p>Aucun contact pour le moment</p>
            <Button variant="secondary" onClick={handleNewContact}>Créer votre premier contact</Button>
          </ListCard>
        ) : filtered.length === 0 ? (
          <ListCard className="p-8 text-center text-muted-foreground">Aucun contact ne correspond à « {search} »</ListCard>
        ) : grouped ? (
          <>
            {groups.list.map((group) => (
              <TableGroup key={group.id} label={group.nom} tone="sent" count={group.rows.length}>
                {renderTable(group.rows, false)}
              </TableGroup>
            ))}
            {groups.unlinked.length > 0 && (
              <TableGroup label="Sans client" tone="draft" count={groups.unlinked.length}>
                {renderTable(groups.unlinked, false)}
              </TableGroup>
            )}
          </>
        ) : (
          <ListCard>{renderTable(flatRows, true)}</ListCard>
        )}
      </div>

      {bulk.isSelectionMode && (
        <BulkActionBar
          selectedCount={bulk.selectedCount}
          actions={[
            {
              label: 'Supprimer',
              icon: <Trash2 className="h-4 w-4" />,
              variant: 'destructive',
              onClick: () => setShowDeleteConfirm(true),
            },
          ]}
          onSelectAll={bulk.selectAll}
          onDeselectAll={bulk.deselectAll}
          onExit={bulk.exitSelectionMode}
          isAllSelected={bulk.isAllSelected}
          totalCount={contacts.length}
        />
      )}

      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title="Supprimer les contacts"
        description={`Vous allez supprimer ${bulk.selectedCount} contact(s). Cette action peut être annulée depuis la corbeille.`}
        confirmLabel="Supprimer"
        variant="destructive"
        loading={isDeleting}
        onConfirm={handleBulkDelete}
      />
    </div>
  );
}
