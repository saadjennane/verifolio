'use client';

import { useCallback, useEffect, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ListCard, formatShortDate } from '@/components/ui/list-kit';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PaymentModal } from './PaymentModal';
import { PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS } from '@/lib/payments/types';
import type { PaymentCreate, PaymentWithRelations } from '@/lib/payments/types';
import { formatCurrency } from '@/lib/utils/currency';
import { appConfirm, notify } from '@/lib/ui/dialogs';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';

type Filter = Record<string, string>;

interface PaymentsManagerProps {
  /** Une ou plusieurs requêtes GET /api/payments (résultats fusionnés, sans doublon) */
  filters: Filter[];
  currency?: string;
  showInvoice?: boolean;
  showMission?: boolean;
  emptyMessage?: string;
  /** Appelé après une modification ou une suppression (pour rafraîchir les totaux) */
  onChanged?: () => void;
  /** Change pour forcer un rechargement (ex. après un nouvel encaissement) */
  reloadKey?: unknown;
}

/** Liste des paiements enregistrés, avec modification et suppression. */
export function PaymentsManager({
  filters,
  currency = DEFAULT_CURRENCY,
  showInvoice = false,
  showMission = false,
  emptyMessage = 'Aucun paiement enregistré',
  onChanged,
  reloadKey,
}: PaymentsManagerProps) {
  const [payments, setPayments] = useState<PaymentWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<PaymentWithRelations | null>(null);
  const filtersKey = JSON.stringify(filters);

  const load = useCallback(async () => {
    const list: Filter[] = JSON.parse(filtersKey);
    try {
      const results = await Promise.all(
        list.map((f) =>
          fetch(`/api/payments?${new URLSearchParams(f).toString()}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => (json?.data ?? []) as PaymentWithRelations[])
        )
      );
      const byId = new Map<string, PaymentWithRelations>();
      results.flat().forEach((p) => byId.set(p.id, p));
      setPayments([...byId.values()].sort((a, b) => b.payment_date.localeCompare(a.payment_date)));
    } finally {
      setLoading(false);
    }
  }, [filtersKey]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const handleDelete = async (p: PaymentWithRelations) => {
    const ok = await appConfirm(
      `Supprimer le paiement du ${formatShortDate(p.payment_date)} (${formatCurrency(Math.abs(p.amount), currency)}) ?`
    );
    if (!ok) return;
    const res = await fetch(`/api/payments/${p.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      notify(json?.error || 'Erreur lors de la suppression', 'error');
      return;
    }
    notify('Paiement supprimé', 'success');
    await load();
    onChanged?.();
  };

  const handleSubmit = async (data: PaymentCreate) => {
    if (!editing) return;
    const res = await fetch(`/api/payments/${editing.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      throw new Error(json?.error || "Erreur lors de l'enregistrement");
    }
    setEditing(null);
    await load();
    onChanged?.();
  };

  if (loading) return <ListCard className="p-5 text-sm text-muted-foreground">Chargement…</ListCard>;

  if (payments.length === 0) {
    return <ListCard className="p-5 text-center text-sm text-muted-foreground">{emptyMessage}</ListCard>;
  }

  return (
    <>
      <ListCard className="overflow-hidden">
        <Table className="table-fixed">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-24">Date</TableHead>
              <TableHead>Détail</TableHead>
              <TableHead className="w-36 text-right">Montant</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.map((p) => {
              const isRefund = p.payment_type === 'refund';
              const detail = [
                PAYMENT_TYPE_LABELS[p.payment_type],
                PAYMENT_METHOD_LABELS[p.payment_method],
                showInvoice && p.invoice ? `Facture ${p.invoice.numero}` : null,
                showMission && p.mission ? p.mission.title : null,
                p.reference ? `Réf. ${p.reference}` : null,
              ].filter(Boolean).join(' · ');
              return (
                <TableRow key={p.id}>
                  <TableCell className="text-muted-foreground">{formatShortDate(p.payment_date)}</TableCell>
                  <TableCell>
                    <div className="truncate text-[13px] text-foreground">{detail}</div>
                    {p.notes && <div className="truncate text-xs text-muted-foreground">{p.notes}</div>}
                  </TableCell>
                  <TableCell className={`text-right font-semibold tabular-nums ${isRefund ? 'text-[#d1304a]' : 'text-[#00a35c]'}`}>
                    {isRefund ? '−' : '+'}{formatCurrency(Math.abs(p.amount), currency)}
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label="Actions du paiement"
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(p)}>Modifier</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => handleDelete(p)} className="text-destructive focus:text-destructive">
                          Supprimer
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ListCard>

      <PaymentModal
        isOpen={!!editing}
        onClose={() => setEditing(null)}
        onSubmit={handleSubmit}
        invoiceId={editing?.invoice_id ?? undefined}
        clientId={editing?.client_id ?? undefined}
        missionId={editing?.mission_id ?? undefined}
        currency={currency}
        editData={
          editing
            ? {
                id: editing.id,
                amount: editing.amount,
                payment_date: editing.payment_date,
                payment_method: editing.payment_method,
                payment_type: editing.payment_type,
                reference: editing.reference,
                notes: editing.notes,
              }
            : undefined
        }
      />
    </>
  );
}
