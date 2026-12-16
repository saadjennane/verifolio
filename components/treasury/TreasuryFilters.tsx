'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ListCard } from '@/components/ui/list-kit';
import { PAYMENT_METHOD_LABELS } from '@/lib/payments/types';
import {
  PERIOD_PRESET_LABELS,
  DIRECTION_LABELS,
  MOVEMENT_TYPE_LABELS,
  getPeriodDates,
} from '@/lib/treasury';
import type {
  TreasuryFilters as TreasuryFiltersType,
  PeriodPreset,
  MovementDirection,
  MovementType,
} from '@/lib/treasury/types';
import type { PaymentMethod } from '@/lib/payments/types';
import { Filter, X, Calendar, Search } from 'lucide-react';

const chip = (active: boolean) =>
  `h-8 rounded-full border px-3 text-[13px] font-medium transition-colors ${
    active ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground hover:text-foreground'
  }`;

const fieldClass =
  'h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

interface TreasuryFiltersProps {
  filters: TreasuryFiltersType;
  onFiltersChange: (filters: TreasuryFiltersType) => void;
  periodPreset: PeriodPreset;
  onPeriodPresetChange: (preset: PeriodPreset) => void;
}

export function TreasuryFilters({
  filters,
  onFiltersChange,
  periodPreset,
  onPeriodPresetChange,
}: TreasuryFiltersProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const handlePeriodChange = (preset: PeriodPreset) => {
    onPeriodPresetChange(preset);

    if (preset !== 'custom') {
      const { from, to } = getPeriodDates(preset);
      onFiltersChange({ ...filters, from_date: from, to_date: to });
    }
  };

  const handleClearFilters = () => {
    onFiltersChange({
      from_date: filters.from_date,
      to_date: filters.to_date,
    });
  };

  const hasActiveFilters =
    filters.direction || filters.movement_type || filters.payment_method || filters.search;

  return (
    <div className="flex flex-col gap-3">
      {/* Period selector */}
      <div role="group" aria-label="Période" className="flex flex-wrap items-center gap-2">
        {(Object.keys(PERIOD_PRESET_LABELS) as PeriodPreset[]).map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={periodPreset === preset}
            className={chip(periodPreset === preset)}
            onClick={() => handlePeriodChange(preset)}
          >
            {PERIOD_PRESET_LABELS[preset]}
          </button>
        ))}
      </div>

      {/* Custom date range */}
      {periodPreset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <input
            type="date"
            value={filters.from_date || ''}
            onChange={(e) => onFiltersChange({ ...filters, from_date: e.target.value })}
            aria-label="Du"
            className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <span className="text-sm text-muted-foreground">a</span>
          <input
            type="date"
            value={filters.to_date || ''}
            onChange={(e) => onFiltersChange({ ...filters, to_date: e.target.value })}
            aria-label="Au"
            className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      )}

      {/* Advanced filters toggle */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced(!showAdvanced)}
          className={`inline-flex items-center gap-1.5 ${chip(showAdvanced)}`}
        >
          <Filter className="h-4 w-4" aria-hidden="true" />
          Filtres avances
          {hasActiveFilters && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
              !
            </span>
          )}
        </button>

        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={handleClearFilters} className="gap-2">
            <X className="h-4 w-4" />
            Effacer les filtres
          </Button>
        )}
      </div>

      {/* Advanced filters panel */}
      {showAdvanced && (
        <ListCard className="grid grid-cols-1 gap-4 p-5 md:grid-cols-4">
          {/* Direction filter */}
          <div>
            <label className="mb-1.5 block text-xs text-muted-foreground">
              Direction
            </label>
            <select
              value={filters.direction || ''}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  direction: (e.target.value as MovementDirection) || undefined,
                })
              }
              className={fieldClass}
            >
              <option value="">Toutes</option>
              {(Object.keys(DIRECTION_LABELS) as MovementDirection[]).map((dir) => (
                <option key={dir} value={dir}>
                  {DIRECTION_LABELS[dir]}
                </option>
              ))}
            </select>
          </div>

          {/* Movement type filter */}
          <div>
            <label className="mb-1.5 block text-xs text-muted-foreground">Type</label>
            <select
              value={filters.movement_type || ''}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  movement_type: (e.target.value as MovementType) || undefined,
                })
              }
              className={fieldClass}
            >
              <option value="">Tous</option>
              {(Object.keys(MOVEMENT_TYPE_LABELS) as MovementType[]).map((type) => (
                <option key={type} value={type}>
                  {MOVEMENT_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>

          {/* Payment method filter */}
          <div>
            <label className="mb-1.5 block text-xs text-muted-foreground">
              Mode de paiement
            </label>
            <select
              value={filters.payment_method || ''}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  payment_method: (e.target.value as PaymentMethod) || undefined,
                })
              }
              className={fieldClass}
            >
              <option value="">Tous</option>
              {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
                <option key={method} value={method}>
                  {PAYMENT_METHOD_LABELS[method]}
                </option>
              ))}
            </select>
          </div>

          {/* Search */}
          <div>
            <label className="mb-1.5 block text-xs text-muted-foreground">
              Recherche
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="text"
                value={filters.search || ''}
                onChange={(e) =>
                  onFiltersChange({ ...filters, search: e.target.value || undefined })
                }
                placeholder="Reference, notes, nom..."
                className={`${fieldClass} pl-9 placeholder:text-muted-foreground`}
              />
            </div>
          </div>
        </ListCard>
      )}
    </div>
  );
}
