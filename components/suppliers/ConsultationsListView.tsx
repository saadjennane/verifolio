'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ListCard, StatusCell, TitleCell } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { CONSULTATION_STATUSES, statusVariants as toVariants, statusLabels as toLabels } from '@/lib/constants/statuses';

interface Consultation {
  id: string;
  title: string;
  description: string | null;
  status: 'open' | 'closed' | 'cancelled';
  created_at: string;
  quotes_count?: number;
}

const statusVariants = toVariants(CONSULTATION_STATUSES);

const statusLabels = toLabels(CONSULTATION_STATUSES);

export function ConsultationsListView() {
  const { openTab } = useTabsStore();
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadConsultations();
  }, []);

  async function loadConsultations() {
    setLoading(true);
    try {
      const res = await fetch('/api/suppliers/consultations');
      if (res.ok) {
        const data = await res.json();
        setConsultations(data.data || []);
      }
    } catch (error) {
      console.error('Error loading consultations:', error);
    } finally {
      setLoading(false);
    }
  }

  function formatDate(dateString: string) {
    return new Date(dateString).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Consultations fournisseurs</h1>
            <p className="text-sm text-muted-foreground">
              Comparez les devis de plusieurs fournisseurs
            </p>
          </div>
          <Button
            onClick={() => openTab({
              type: 'new-supplier-consultation',
              path: '/suppliers/consultations/new',
              title: 'Nouvelle consultation',
            }, true)}
          >
            Nouvelle consultation
          </Button>
        </div>

        {/* Content */}
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Chargement...</div>
        ) : consultations.length === 0 ? (
          <ListCard className="flex flex-col items-center gap-4 p-8 text-center text-muted-foreground">
            <p>Aucune consultation</p>
            <Button
              onClick={() => openTab({
                type: 'new-supplier-consultation',
                path: '/suppliers/consultations/new',
                title: 'Nouvelle consultation',
              }, true)}
            >
              Créer une consultation
            </Button>
          </ListCard>
        ) : (
          <ListCard>
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[30%]">Titre</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-28 text-right">Devis reçus</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                  <TableHead className="w-32">Créée le</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {consultations.map((consultation) => (
                  <TableRow
                    key={consultation.id}
                    className="cursor-pointer"
                    onClick={() => openTab({
                      type: 'supplier-consultation',
                      path: `/suppliers/consultations/${consultation.id}`,
                      title: consultation.title,
                      entityId: consultation.id,
                    }, false)}
                  >
                    <TableCell><TitleCell title={consultation.title} /></TableCell>
                    <TableCell className="truncate text-[13px] text-muted-foreground" title={consultation.description || undefined}>
                      {consultation.description || '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{consultation.quotes_count || 0}</TableCell>
                    <StatusCell
                      tone={statusVariants[consultation.status] ?? 'draft'}
                      label={statusLabels[consultation.status]}
                    />
                    <TableCell className="tabular-nums text-muted-foreground">{formatDate(consultation.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ListCard>
        )}
      </div>
    </div>
  );
}
