'use client';

import { MoreHorizontal, Zap, ExternalLink } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import {
  ListCard,
  StatusCell,
  TableGroup,
  TitleCell,
  formatShortDate,
  groupByStatus,
} from '@/components/ui/list-kit';
import { formatCurrency } from '@/lib/utils/currency';
import { useTabsStore } from '@/lib/stores/tabs-store';
import type { SubscriptionWithSupplier } from '@/lib/subscriptions';
import {
  FREQUENCY_LABELS,
  FREQUENCY_SHORT_LABELS,
  DUE_STATUS_COLORS,
} from '@/lib/subscriptions';
import { SUBSCRIPTION_STATUSES } from '@/lib/constants/statuses';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';

interface SubscriptionListProps {
  subscriptions: SubscriptionWithSupplier[];
  currency?: string;
  /** Groupes par statut (actifs, suspendus, résiliés) ou liste unique */
  grouped?: boolean;
  onEdit: (subscription: SubscriptionWithSupplier) => void;
  onSuspend: (subscription: SubscriptionWithSupplier) => void;
  onResume: (subscription: SubscriptionWithSupplier) => void;
  onCancel: (subscription: SubscriptionWithSupplier) => void;
  onViewDetails: (subscription: SubscriptionWithSupplier) => void;
}

function frequencyLabel(subscription: SubscriptionWithSupplier): string {
  if (subscription.frequency === 'custom' && subscription.frequency_days) {
    return `Tous les ${subscription.frequency_days} j`;
  }
  return FREQUENCY_LABELS[subscription.frequency] ?? subscription.frequency;
}

export function SubscriptionList({
  subscriptions,
  currency = DEFAULT_CURRENCY,
  grouped = true,
  onEdit,
  onSuspend,
  onResume,
  onCancel,
  onViewDetails,
}: SubscriptionListProps) {
  const { openTab } = useTabsStore();

  const handleViewSupplier = (subscription: SubscriptionWithSupplier) => {
    openTab({
      type: 'supplier',
      path: `/suppliers/${subscription.supplier_id}`,
      title: subscription.supplier_name,
      entityId: subscription.supplier_id,
    }, true);
  };

  const renderDue = (subscription: SubscriptionWithSupplier) => {
    if (subscription.status === 'cancelled') {
      return subscription.cancelled_at ? (
        <span className="text-muted-foreground">Résilié le {formatShortDate(subscription.cancelled_at)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      );
    }
    if (subscription.status === 'active' && subscription.due_status) {
      return (
        <div className="flex flex-col items-end gap-0.5">
          <span className={`font-medium ${DUE_STATUS_COLORS[subscription.due_status]}`}>
            {formatShortDate(subscription.next_due_date)}
          </span>
          {subscription.due_status === 'overdue' && (
            <span className="text-xs text-[#d1304a]">À payer</span>
          )}
        </div>
      );
    }
    return <span className="text-muted-foreground">{formatShortDate(subscription.next_due_date)}</span>;
  };

  const renderTable = (rows: SubscriptionWithSupplier[]) => (
    <Table className="table-fixed">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Abonnement</TableHead>
          <TableHead className="w-28">Prélèvement</TableHead>
          <TableHead className="w-32">Fréquence</TableHead>
          <TableHead className="w-36 text-right">Montant</TableHead>
          <TableHead className="w-36 text-right">Prochaine échéance</TableHead>
          <TableHead className="w-32 text-center">Statut</TableHead>
          <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((subscription) => {
          const isActive = subscription.status === 'active';
          const isSuspended = subscription.status === 'suspended';
          const isCancelled = subscription.status === 'cancelled';
          const status = SUBSCRIPTION_STATUSES[subscription.status];

          return (
            <TableRow
              key={subscription.id}
              className="cursor-pointer"
              onClick={() => onViewDetails(subscription)}
            >
              <TableCell>
                <TitleCell title={subscription.name} subtitle={subscription.supplier_name} />
              </TableCell>
              <TableCell>
                {subscription.auto_debit ? (
                  <span className="inline-flex h-6 items-center gap-1 rounded-md bg-[#00c875] px-2 text-[12px] font-medium text-[#1f2024]">
                    <Zap className="h-3 w-3" aria-hidden="true" />
                    Auto
                  </span>
                ) : (
                  <span className="inline-flex h-6 items-center rounded-md bg-muted px-2 text-[12px] font-medium text-muted-foreground">
                    Manuel
                  </span>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground">{frequencyLabel(subscription)}</TableCell>
              <TableCell className="text-right tabular-nums">
                <span className="font-medium text-foreground">
                  {formatCurrency(subscription.amount, subscription.currency || currency)}
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {FREQUENCY_SHORT_LABELS[subscription.frequency]}
                </span>
              </TableCell>
              <TableCell className="text-right">{renderDue(subscription)}</TableCell>
              <StatusCell tone={status?.tone ?? 'draft'} label={status?.label ?? subscription.status} />
              <TableCell className="px-2 text-right">
                <DropdownMenu>
                  <DropdownMenuTrigger
                    className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                    {!isCancelled && (
                      <DropdownMenuItem onClick={() => onEdit(subscription)}>
                        Modifier
                      </DropdownMenuItem>
                    )}

                    {isActive && (
                      <DropdownMenuItem onClick={() => onSuspend(subscription)}>
                        Suspendre
                      </DropdownMenuItem>
                    )}

                    {isSuspended && (
                      <DropdownMenuItem onClick={() => onResume(subscription)}>
                        Réactiver
                      </DropdownMenuItem>
                    )}

                    <DropdownMenuSeparator />

                    <DropdownMenuItem onClick={() => handleViewSupplier(subscription)}>
                      <ExternalLink className="h-4 w-4 mr-2" />
                      Voir le fournisseur
                    </DropdownMenuItem>

                    {!isCancelled && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => onCancel(subscription)}
                          className="text-destructive focus:text-destructive"
                        >
                          Résilier
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );

  if (subscriptions.length === 0) {
    return (
      <ListCard className="p-8 text-center text-muted-foreground">
        <p>Aucun abonnement</p>
        <p className="mt-1 text-sm">Créez votre premier abonnement pour commencer</p>
      </ListCard>
    );
  }

  if (!grouped) {
    return <ListCard>{renderTable(subscriptions)}</ListCard>;
  }

  // Grouper par statut (actifs en premier, puis suspendus, puis résiliés)
  return (
    <>
      {groupByStatus(subscriptions, (s) => s.status, Object.keys(SUBSCRIPTION_STATUSES)).map((group) => {
        const def = SUBSCRIPTION_STATUSES[group.status];
        return (
          <TableGroup
            key={group.status || 'other'}
            label={def?.label ?? 'Autres'}
            tone={def?.tone ?? 'draft'}
            count={group.rows.length}
          >
            {renderTable(group.rows)}
          </TableGroup>
        );
      })}
    </>
  );
}
