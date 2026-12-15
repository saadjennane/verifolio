'use client';

import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/Button';
import {
  TreasuryKPICards,
  TreasuryFilters,
  TreasuryTable,
  EncaissementModal,
  DecaissementModal,
} from '@/components/treasury';
import type {
  TreasuryKPIs,
  TreasuryMovement,
  TreasuryFilters as TreasuryFiltersType,
  CreateEncaissementPayload,
  CreateDecaissementPayload,
  PendingClientInvoice,
  PendingSupplierInvoice,
  PeriodPreset,
} from '@/lib/treasury/types';
import { getPeriodDates, PERIOD_PRESET_LABELS } from '@/lib/treasury';
import { ArrowDownCircle, ArrowUpCircle, RefreshCw } from 'lucide-react';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';

export function TreasuryTab() {
  const [kpis, setKpis] = useState<TreasuryKPIs | null>(null);
  const [movements, setMovements] = useState<TreasuryMovement[]>([]);
  const [pendingClientInvoices, setPendingClientInvoices] = useState<PendingClientInvoice[]>([]);
  const [pendingSupplierInvoices, setPendingSupplierInvoices] = useState<PendingSupplierInvoice[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [currency, setCurrency] = useState<string>(DEFAULT_CURRENCY);

  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('this_month');
  const [filters, setFilters] = useState<TreasuryFiltersType>(() => {
    const { from, to } = getPeriodDates('this_month');
    return { from_date: from, to_date: to };
  });

  const [showEncaissementModal, setShowEncaissementModal] = useState(false);
  const [showDecaissementModal, setShowDecaissementModal] = useState(false);

  // Fetch data
  const fetchData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const queryParams = new URLSearchParams();
      if (filters.from_date) queryParams.set('from_date', filters.from_date);
      if (filters.to_date) queryParams.set('to_date', filters.to_date);
      if (filters.direction) queryParams.set('direction', filters.direction);
      if (filters.movement_type) queryParams.set('movement_type', filters.movement_type);
      if (filters.payment_method) queryParams.set('payment_method', filters.payment_method);
      if (filters.search) queryParams.set('search', filters.search);

      const [kpisRes, movementsRes, pendingClientRes, pendingSupplierRes] = await Promise.all([
        fetch(`/api/treasury/summary?${queryParams}`),
        fetch(`/api/treasury/movements?${queryParams}`),
        fetch('/api/treasury/pending?type=client'),
        fetch('/api/treasury/pending?type=supplier'),
      ]);

      const [kpisJson, movementsJson, pendingClientJson, pendingSupplierJson] = await Promise.all([
        kpisRes.json(),
        movementsRes.json(),
        pendingClientRes.json(),
        pendingSupplierRes.json(),
      ]);

      setKpis(kpisJson.data);
      setMovements(movementsJson.data || []);
      setPendingClientInvoices(pendingClientJson.data || []);
      setPendingSupplierInvoices(pendingSupplierJson.data || []);
    } catch (error) {
      console.error('Error fetching treasury data:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filters]);

  // Fetch currency setting
  useEffect(() => {
    fetch('/api/settings/currency')
      .then((res) => res.json())
      .then((response) => {
        if (response.data?.currency) setCurrency(response.data.currency);
      })
      .catch(console.error);
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleEncaissement = async (data: CreateEncaissementPayload) => {
    const res = await fetch('/api/treasury/encaissement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erreur');
    }
    fetchData(true);
  };

  const handleDecaissement = async (data: CreateDecaissementPayload) => {
    const res = await fetch('/api/treasury/decaissement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erreur');
    }
    fetchData(true);
  };

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Trésorerie</h1>
            <p className="text-sm text-muted-foreground">
              {periodPreset !== 'custom' && PERIOD_PRESET_LABELS[periodPreset]
                ? `${PERIOD_PRESET_LABELS[periodPreset]} · `
                : ''}
              {loading ? 'Encaissements et décaissements' : `${movements.length} mouvement${movements.length > 1 ? 's' : ''}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => fetchData(true)}
              disabled={refreshing}
              className="border-border bg-card"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Actualiser
            </Button>
            <Button
              onClick={() => setShowEncaissementModal(true)}
              className="bg-[#00a35c] text-white hover:bg-[#00a35c]/90"
            >
              <ArrowDownCircle className="h-4 w-4" />
              Encaisser
            </Button>
            <Button
              onClick={() => setShowDecaissementModal(true)}
              className="bg-[#d1304a] text-white hover:bg-[#d1304a]/90"
            >
              <ArrowUpCircle className="h-4 w-4" />
              Décaisser
            </Button>
          </div>
        </div>

        {/* KPI Cards */}
        <TreasuryKPICards kpis={kpis} currency={currency} loading={loading} />

        {/* Filters */}
        <TreasuryFilters
          filters={filters}
          onFiltersChange={setFilters}
          periodPreset={periodPreset}
          onPeriodPresetChange={setPeriodPreset}
        />

        {/* Movements Table */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-[15px] font-semibold text-foreground">Journal des mouvements</h2>
            <span className="text-[13px] text-muted-foreground">{movements.length}</span>
          </div>
          <TreasuryTable movements={movements} currency={currency} loading={loading} />
        </section>
      </div>

      {/* Modals */}
      <EncaissementModal
        isOpen={showEncaissementModal}
        onClose={() => setShowEncaissementModal(false)}
        onSubmit={handleEncaissement}
        pendingInvoices={pendingClientInvoices}
        currency={currency}
      />

      <DecaissementModal
        isOpen={showDecaissementModal}
        onClose={() => setShowDecaissementModal(false)}
        onSubmit={handleDecaissement}
        pendingInvoices={pendingSupplierInvoices}
        currency={currency}
      />
    </div>
  );
}
