'use client';

import { useState, useEffect } from 'react';
import { RefreshCw, TrendingUp, AlertCircle, Target, ChevronRight } from 'lucide-react';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';

interface OverdueInvoice {
  id: string;
  number: string;
  clientName: string;
  amount: number;
  dueDate: string;
  daysOverdue: number;
}

interface Action {
  id: string;
  type: 'relance' | 'suivi' | 'action';
  label: string;
  entityType: 'invoice' | 'quote' | 'deal';
  entityId: string;
}

interface DashboardReport {
  revenue: number;
  unpaid: number;
  overdueCount: number;
  overdueInvoices: OverdueInvoice[];
  actions: Action[];
  currency: string;
}

export function DailyReportCard() {
  const { openTab } = useTabsStore();
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchReport = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/dashboard/report');
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Erreur de chargement');
      }

      setReport(data.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, []);

  const handleActionClick = (action: Action) => {
    const pathMap: Record<string, string> = {
      invoice: '/invoices',
      quote: '/quotes',
      deal: '/deals',
    };
    const basePath = pathMap[action.entityType];
    if (basePath) {
      openTab(
        {
          type: action.entityType as 'invoice' | 'quote' | 'deal',
          path: `${basePath}/${action.entityId}`,
          title: action.label.slice(0, 30),
          entityId: action.entityId,
        },
        true
      );
    }
  };

  const formatCurrency = (amount: number) => {
    const symbol = getCurrencySymbol(report?.currency || DEFAULT_CURRENCY);
    return `${amount.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} ${symbol}`;
  };

  if (loading) {
    return (
      <section className="flex flex-col gap-3">
        <div className="h-5 w-40 animate-pulse rounded bg-muted" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="flex animate-pulse flex-col gap-2 rounded-xl border border-border bg-card p-5">
              <div className="h-4 w-1/3 rounded bg-muted" />
              <div className="h-8 w-1/2 rounded bg-muted" />
            </div>
          ))}
        </div>
        <div className="flex animate-pulse flex-col gap-2 rounded-xl border border-border bg-card p-5">
          <div className="h-4 w-3/4 rounded bg-muted" />
          <div className="h-4 w-2/3 rounded bg-muted" />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-destructive">
            <AlertCircle className="h-4 w-4" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => fetchReport()}
            className="text-sm font-medium text-primary hover:underline"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  if (!report) return null;

  return (
    <section className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#0067d6]" />
        <TrendingUp className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-[15px] font-semibold text-foreground">Rapport du jour</h2>
        <button
          onClick={() => fetchReport(true)}
          disabled={refreshing}
          className="ml-auto rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          title="Actualiser"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <MetricCard
          label="CA du mois"
          value={formatCurrency(report.revenue)}
          color="green"
        />
        <MetricCard
          label="Impayés"
          value={formatCurrency(report.unpaid)}
          color={report.unpaid > 0 ? 'orange' : 'gray'}
          onClick={() => openTab({ type: 'documents', path: '/documents?tab=invoices&filter=unpaid', title: 'Factures impayées' })}
        />
        <MetricCard
          label="Factures en retard"
          value={report.overdueCount.toString()}
          color={report.overdueCount > 0 ? 'red' : 'gray'}
          onClick={() => openTab({ type: 'documents', path: '/documents?tab=invoices&filter=overdue', title: 'Factures en retard' })}
        />
      </div>

      {/* Actions */}
      {report.actions.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-5 py-3">
            <Target className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-[13px] font-semibold text-foreground">Actions prioritaires</h3>
          </div>
          <div className="divide-y divide-border">
            {report.actions.map((action, index) => (
              <button
                key={action.id}
                onClick={() => handleActionClick(action)}
                className="group flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-muted/50"
              >
                <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[#0067d6] text-[11px] font-semibold text-white">
                  {index + 1}
                </span>
                <span className="flex-1 text-sm text-foreground">{action.label}</span>
                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {report.actions.length === 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-5 py-3">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#00c875]" />
          <span className="text-sm text-foreground">
            Tout est en ordre ! Aucune action urgente.
          </span>
        </div>
      )}
    </section>
  );
}

interface MetricCardProps {
  label: string;
  value: string;
  color: 'green' | 'orange' | 'red' | 'gray';
  onClick?: () => void;
}

function MetricCard({ label, value, color, onClick }: MetricCardProps) {
  const colorClasses = {
    green: 'text-[#00a35c]',
    orange: 'text-[#e2871a]',
    red: 'text-[#d1304a]',
    gray: 'text-foreground',
  };
  const accentClasses = {
    green: 'bg-[#00a35c]',
    orange: 'bg-[#fdab3d]',
    red: 'bg-[#d1304a]',
    gray: 'bg-[#c4c7d4]',
  };

  const content = (
    <>
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${accentClasses[color]}`} />
        <span className="text-[13px] text-muted-foreground">{label}</span>
        {onClick && <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground group-hover:text-foreground" />}
      </div>
      <p className={`text-2xl font-semibold tabular-nums ${colorClasses[color]}`}>{value}</p>
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="group flex flex-col gap-2 rounded-xl border border-border bg-card p-5 text-left transition-colors hover:bg-muted/50"
      >
        {content}
      </button>
    );
  }
  return <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-5">{content}</div>;
}
