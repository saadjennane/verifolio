'use client';

import { formatCurrency } from '@/lib/utils/currency';
import { PAYMENT_METHOD_LABELS } from '@/lib/payments/types';
import type { TreasuryMovement } from '@/lib/treasury/types';
import { FileText, ExternalLink } from 'lucide-react';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { useMemo } from 'react';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ListCard, NameAvatar, formatShortDate } from '@/components/ui/list-kit';

interface TreasuryTableProps {
  movements: TreasuryMovement[];
  currency?: string;
  loading?: boolean;
}

function getMovementLabel(movement: TreasuryMovement): string {
  return movement.direction === 'in' ? 'Paiement client' : 'Paiement fournisseur';
}

function isPartialPayment(movement: TreasuryMovement): boolean {
  return (
    movement.payment_type === 'payment' ||
    movement.payment_type === 'supplier_payment'
  );
}

export function TreasuryTable({ movements, currency = DEFAULT_CURRENCY, loading }: TreasuryTableProps) {
  const { openTab } = useTabsStore();

  // Calculate totals
  const { totalIn, totalOut } = useMemo(() => {
    return movements.reduce(
      (acc, m) => {
        if (m.direction === 'in') {
          acc.totalIn += m.amount;
        } else {
          acc.totalOut += m.amount;
        }
        return acc;
      },
      { totalIn: 0, totalOut: 0 }
    );
  }, [movements]);

  if (loading) {
    return (
      <div className="bg-background rounded-xl border border-border overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="text-left p-4 text-sm font-medium text-muted-foreground">Date</th>
              <th className="text-left p-4 text-sm font-medium text-muted-foreground">
                Designation
              </th>
              <th className="text-right p-4 text-sm font-medium text-green-600">IN</th>
              <th className="text-right p-4 text-sm font-medium text-red-600">OUT</th>
            </tr>
          </thead>
          <tbody>
            {[...Array(5)].map((_, i) => (
              <tr key={i} className="border-b border-border animate-pulse">
                <td className="p-4">
                  <div className="h-4 bg-muted rounded w-24" />
                </td>
                <td className="p-4">
                  <div className="h-4 bg-muted rounded w-48" />
                </td>
                <td className="p-4">
                  <div className="h-4 bg-muted rounded w-20 ml-auto" />
                </td>
                <td className="p-4">
                  <div className="h-4 bg-muted rounded w-20 ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (movements.length === 0) {
    return (
      <div className="bg-background rounded-xl border border-border p-12 text-center">
        <FileText className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
        <p className="text-lg font-medium text-foreground mb-1">Aucun mouvement</p>
        <p className="text-sm text-muted-foreground">
          Aucun mouvement de tresorerie pour cette periode
        </p>
      </div>
    );
  }

  const handleInvoiceClick = (movement: TreasuryMovement) => {
    if (movement.document_type === 'supplier_invoice' && movement.supplier_invoice_id) {
      openTab(
        {
          type: 'supplier-invoice',
          path: `/suppliers/invoices/${movement.supplier_invoice_id}`,
          title: movement.document_numero || 'Facture fournisseur',
          entityId: movement.supplier_invoice_id,
        },
        false
      );
    } else if (movement.invoice_id) {
      openTab(
        {
          type: 'invoice',
          path: `/invoices/${movement.invoice_id}`,
          title: movement.document_numero || 'Facture',
          entityId: movement.invoice_id,
        },
        false
      );
    }
  };


  const amountCell = (movement: TreasuryMovement, sign: '+' | '-', tone: string) => (
    <div className="flex flex-col items-end gap-0.5">
      <span className={`font-semibold tabular-nums ${tone}`}>
        {sign}{formatCurrency(movement.amount, currency)}
      </span>
      {movement.document_total ? (
        <span className="text-[12px] tabular-nums text-muted-foreground">
          / {formatCurrency(movement.document_total, currency)}
        </span>
      ) : null}
    </div>
  );

  return (
    <ListCard>
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-28">Date</TableHead>
            <TableHead className="w-[30%]">{'Client / fournisseur'}</TableHead>
            <TableHead>Détail</TableHead>
            <TableHead className="w-40 text-right">
              <div className="flex flex-col items-end leading-tight">
                <span>Encaissé</span>
                <span className="text-[12px] font-normal tabular-nums text-[#00a35c]">{formatCurrency(totalIn, currency)}</span>
              </div>
            </TableHead>
            <TableHead className="w-40 text-right">
              <div className="flex flex-col items-end leading-tight">
                <span>Décaissé</span>
                <span className="text-[12px] font-normal tabular-nums text-[#d1304a]">{formatCurrency(totalOut, currency)}</span>
              </div>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {movements.map((movement) => {
            const isAdvance = movement.payment_type === 'advance' || movement.payment_type === 'supplier_advance';
            const isRefund = movement.payment_type === 'refund' || movement.payment_type === 'supplier_refund';
            const detail = [
              PAYMENT_METHOD_LABELS[movement.payment_method],
              movement.reference ? `Réf. ${movement.reference}` : null,
            ].filter(Boolean).join(' · ');
            return (
              <TableRow key={movement.id}>
                <TableCell className="text-muted-foreground">{formatShortDate(movement.date)}</TableCell>
                <TableCell>
                  <NameAvatar name={movement.counterpart_name || getMovementLabel(movement)} />
                </TableCell>
                <TableCell>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      {movement.document_numero ? (
                        <button
                          onClick={() => handleInvoiceClick(movement)}
                          className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary hover:underline"
                        >
                          {movement.document_numero}
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="font-medium text-foreground">{getMovementLabel(movement)}</span>
                      )}
                      {isAdvance && (
                        <span className="inline-flex h-5 items-center rounded-md bg-[#8e4bd0] px-1.5 text-[11px] font-medium text-white">Avance</span>
                      )}
                      {isRefund && (
                        <span className="inline-flex h-5 items-center rounded-md bg-[#fdab3d] px-1.5 text-[11px] font-medium text-[#323338]">Remboursement</span>
                      )}
                    </div>
                    {detail && <span className="truncate text-xs text-muted-foreground">{detail}</span>}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  {movement.direction === 'in' && amountCell(movement, '+', 'text-[#00a35c]')}
                </TableCell>
                <TableCell className="text-right">
                  {movement.direction === 'out' && amountCell(movement, '-', 'text-[#d1304a]')}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </ListCard>
  );
}
