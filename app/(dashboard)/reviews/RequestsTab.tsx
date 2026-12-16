'use client';

import { useEffect, useState } from 'react';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { createClient } from '@/lib/supabase/client';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  GroupToggle,
  ListCard,
  NameAvatar,
  StatusCell,
  TableGroup,
  TitleCell,
  formatShortDate,
  groupByStatus,
  useGroupedView,
} from '@/components/ui/list-kit';
import { REVIEW_REQUEST_STATUSES } from '@/lib/constants/statuses';

interface ReviewRequest {
  id: string;
  title: string;
  status: 'sent' | 'pending' | 'responded';
  sent_at: string;
  last_reminded_at?: string | null;
  client_id: string;
  invoice_id: string;
  created_at: string;
}

interface ClientRef {
  id: string;
  nom: string;
}

interface InvoiceRef {
  id: string;
  numero: string;
  missionTitle?: string | null;
}

export default function RequestsTab() {
  const { openTab } = useTabsStore();
  const [requests, setRequests] = useState<ReviewRequest[]>([]);
  const [clients, setClients] = useState<Record<string, ClientRef>>({});
  const [invoices, setInvoices] = useState<Record<string, InvoiceRef>>({});
  const [loading, setLoading] = useState(true);
  const [grouped, setGrouped] = useGroupedView('review-requests-grouped');

  useEffect(() => {
    fetchRequests();
  }, []);

  async function fetchRequests() {
    try {
      setLoading(true);

      // Récupérer les demandes
      const resRequests = await fetch('/api/reviews/requests');
      const dataRequests = await resRequests.json();

      if (dataRequests.requests) {
        const list: ReviewRequest[] = dataRequests.requests;
        setRequests(list);

        // Récupérer les clients
        const resClients = await fetch('/api/clients');
        const dataClients = await resClients.json();
        if (dataClients.clients) {
          const clientsMap: Record<string, ClientRef> = {};
          for (const client of dataClients.clients as ClientRef[]) {
            clientsMap[client.id] = client;
          }
          setClients(clientsMap);
        }

        // Numéro de facture et mission liée, pour l'affichage
        const invoiceIds = [...new Set(list.map((r) => r.invoice_id).filter((id): id is string => typeof id === 'string'))];
        const invoicesMap: Record<string, InvoiceRef> = {};
        for (const id of invoiceIds) {
          invoicesMap[id] = { id, numero: `Facture ${id.slice(0, 8)}` };
        }
        if (invoiceIds.length > 0) {
          const supabase = createClient();
          const { data: invoiceRows } = await supabase
            .from('invoices')
            .select('id, numero, mission:missions!invoices_mission_id_fkey(title)')
            .in('id', invoiceIds);
          for (const row of (invoiceRows ?? []) as { id: string; numero: string | null; mission: { title: string | null } | { title: string | null }[] | null }[]) {
            const mission = Array.isArray(row.mission) ? row.mission[0] : row.mission;
            invoicesMap[row.id] = {
              id: row.id,
              numero: row.numero || invoicesMap[row.id]?.numero || 'Facture',
              missionTitle: mission?.title ?? null,
            };
          }
        }
        setInvoices(invoicesMap);
      }
    } catch (error) {
      console.error('Error fetching requests:', error);
    } finally {
      setLoading(false);
    }
  }

  function openRequest(request: ReviewRequest) {
    openTab(
      {
        type: 'review-request',
        path: `/reviews/requests/${request.id}`,
        title: request.title || 'Demande d\'avis',
        entityId: request.id,
      },
      true
    );
  }

  function renderTable(rows: ReviewRequest[]) {
    return (
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Demande</TableHead>
            <TableHead className="w-[26%]">Client</TableHead>
            <TableHead className="w-32 text-center">Statut</TableHead>
            <TableHead className="w-24 text-right">Envoyée</TableHead>
            <TableHead className="w-24 text-right">Relance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((request) => {
            const client = clients[request.client_id];
            const invoice = invoices[request.invoice_id];
            const status = REVIEW_REQUEST_STATUSES[request.status] ?? REVIEW_REQUEST_STATUSES.sent;
            const subtitle = [invoice?.missionTitle, invoice?.numero].filter(Boolean).join(' · ');

            return (
              <TableRow
                key={request.id}
                onClick={() => openRequest(request)}
                className="cursor-pointer"
                title="Voir le détail"
              >
                <TableCell>
                  <TitleCell title={request.title} subtitle={subtitle || undefined} />
                </TableCell>
                <TableCell>
                  <NameAvatar name={client?.nom || 'Client inconnu'} />
                </TableCell>
                <StatusCell tone={status.tone} label={status.label} />
                <TableCell className="text-right text-muted-foreground">{formatShortDate(request.sent_at)}</TableCell>
                <TableCell className="text-right text-muted-foreground">{formatShortDate(request.last_reminded_at)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  }

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground">Chargement…</div>;
  }

  if (requests.length === 0) {
    return (
      <ListCard className="p-8 text-center text-muted-foreground">
        Aucune demande d&apos;avis pour le moment.
      </ListCard>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {requests.length} demande{requests.length > 1 ? 's' : ''}
        </p>
        <GroupToggle grouped={grouped} onChange={setGrouped} />
      </div>

      {grouped ? (
        groupByStatus(requests, (r) => r.status, Object.keys(REVIEW_REQUEST_STATUSES)).map((group) => {
          const def = REVIEW_REQUEST_STATUSES[group.status];
          return (
            <TableGroup key={group.status || 'other'} label={def?.label ?? 'Autres'} tone={def?.tone ?? 'draft'} count={group.rows.length}>
              {renderTable(group.rows)}
            </TableGroup>
          );
        })
      ) : (
        <ListCard>{renderTable(requests)}</ListCard>
      )}
    </div>
  );
}
