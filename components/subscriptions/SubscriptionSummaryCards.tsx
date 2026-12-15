'use client';

import { formatCurrency } from '@/lib/utils/currency';
import type { SubscriptionsSummary } from '@/lib/subscriptions';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';

interface SubscriptionSummaryCardsProps {
  summary: SubscriptionsSummary | null;
  currency?: string;
  loading?: boolean;
}

const cardClass = 'flex flex-col gap-2 rounded-xl border border-border bg-card p-5';

export function SubscriptionSummaryCards({
  summary,
  currency = DEFAULT_CURRENCY,
  loading = false,
}: SubscriptionSummaryCardsProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={`${cardClass} animate-pulse`}>
            <div className="h-4 w-20 rounded bg-muted" />
            <div className="h-7 w-24 rounded bg-muted" />
          </div>
        ))}
      </div>
    );
  }

  const overdue = summary?.overdue_payments || 0;
  const cards = [
    {
      label: 'Coût mensuel',
      value: formatCurrency(summary?.total_monthly || 0, currency),
      accent: 'bg-[#0067d6]',
      valueClass: 'text-foreground',
    },
    {
      label: 'Abonnements actifs',
      value: String(summary?.active_count || 0),
      accent: 'bg-[#00c875]',
      valueClass: 'text-foreground',
    },
    {
      label: 'À payer',
      value: String(summary?.pending_payments || 0),
      accent: 'bg-[#fdab3d]',
      valueClass: 'text-foreground',
    },
    {
      label: 'En retard',
      value: String(overdue),
      accent: overdue ? 'bg-[#d1304a]' : 'bg-[#c4c7d4]',
      valueClass: overdue ? 'text-[#d1304a]' : 'text-foreground',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {cards.map((card) => (
        <div key={card.label} className={cardClass}>
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${card.accent}`} />
            <span className="text-[13px] text-muted-foreground">{card.label}</span>
          </div>
          <span className={`text-2xl font-semibold tabular-nums ${card.valueClass}`}>{card.value}</span>
        </div>
      ))}
    </div>
  );
}
