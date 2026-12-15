'use client';

import type { ReactNode } from 'react';
import { formatCurrency } from '@/lib/utils/currency';
import type { TreasuryKPIs } from '@/lib/treasury/types';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';

interface TreasuryKPICardsProps {
  kpis: TreasuryKPIs | null;
  currency?: string;
  loading?: boolean;
}

const IN_COLOR = 'text-[#00a35c]';
const OUT_COLOR = 'text-[#d1304a]';

function KPICard({
  label,
  accent,
  children,
  footer,
}: {
  label: string;
  /** Classe de fond de la pastille devant le libellé */
  accent: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-5">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${accent}`} />
        <span className="text-[13px] text-muted-foreground">{label}</span>
      </div>
      {children}
      {footer}
    </div>
  );
}

export function TreasuryKPICards({ kpis, currency = DEFAULT_CURRENCY, loading }: TreasuryKPICardsProps) {
  if (loading || !kpis) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="flex animate-pulse flex-col gap-2 rounded-xl border border-border bg-card p-5">
            <div className="h-4 w-1/3 rounded bg-muted" />
            <div className="h-8 w-1/2 rounded bg-muted" />
          </div>
        ))}
      </div>
    );
  }

  const soldeNet = kpis.solde_net;
  const isPositive = soldeNet >= 0;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {/* Solde net */}
      <KPICard label="Solde" accent={isPositive ? 'bg-[#00a35c]' : 'bg-[#d1304a]'}>
        <p className={`text-2xl font-semibold tabular-nums ${isPositive ? IN_COLOR : OUT_COLOR}`}>
          {soldeNet > 0 ? '+' : ''}
          {formatCurrency(soldeNet, currency)}
        </p>
      </KPICard>

      {/* À encaisser */}
      <KPICard
        label="À encaisser"
        accent="bg-[#00a35c]"
        footer={
          kpis.en_retard_encaissement > 0 ? (
            <span className={`text-[13px] font-medium tabular-nums ${OUT_COLOR}`}>
              dont {formatCurrency(kpis.en_retard_encaissement, currency)} en retard
            </span>
          ) : null
        }
      >
        <p className={`text-2xl font-semibold tabular-nums ${IN_COLOR}`}>
          {formatCurrency(kpis.a_encaisser, currency)}
        </p>
      </KPICard>

      {/* À payer */}
      <KPICard
        label="À payer"
        accent="bg-[#d1304a]"
        footer={
          kpis.en_retard_paiement > 0 ? (
            <span className={`text-[13px] font-medium tabular-nums ${OUT_COLOR}`}>
              dont {formatCurrency(kpis.en_retard_paiement, currency)} en retard
            </span>
          ) : null
        }
      >
        <p className={`text-2xl font-semibold tabular-nums ${OUT_COLOR}`}>
          {formatCurrency(kpis.a_payer, currency)}
        </p>
      </KPICard>
    </div>
  );
}
