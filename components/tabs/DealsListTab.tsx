'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { notify } from '@/lib/ui/dialogs';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableFooter, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { StatusMenuCell } from '@/components/ui/status-menu-cell';
import { changeDealStatus, dealStatusOptions } from '@/lib/deals/status-flow';
import {
  GroupToggle,
  ListCard,
  NameAvatar,
  TableGroup,
  TitleCell,
  formatMoney,
  formatShortDate,
  groupByStatus,
  useGroupedView,
} from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { useRefreshTrigger } from '@/lib/hooks/useRefreshTrigger';
import { DealKanbanView } from '@/components/deals/DealKanbanView';
import { getCurrencySymbol } from '@/lib/utils/currency';
import type { DealListItem } from '@/lib/deals';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { DEAL_STATUSES } from '@/lib/constants/statuses';

type ViewMode = 'list' | 'kanban';

export function DealsListTab() {
  const { openTab } = useTabsStore();
  const [deals, setDeals] = useState<DealListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [filterBadges, setFilterBadges] = useState<string[]>([]);
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [currency, setCurrency] = useState<string>(DEFAULT_CURRENCY);
  const [grouped, setGrouped] = useGroupedView('deals-grouped');

  // Load view mode from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem('deals-view-mode');
    if (saved === 'list' || saved === 'kanban') {
      setViewMode(saved);
    }
  }, []);

  useEffect(() => {
    loadDeals();
    loadCurrency();
  }, []);

  async function loadCurrency() {
    try {
      const res = await fetch('/api/settings/currency');
      if (res.ok) {
        const data = await res.json();
        setCurrency(data.data?.currency || DEFAULT_CURRENCY);
      }
    } catch (error) {
      console.error('Error loading currency:', error);
    }
  }

  const loadDeals = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();

      const query = supabase
        .from('deals')
        .select(`
          *,
          client:clients(id, nom),
          tags:deal_tags(*),
          badges:deal_badges(*),
          missions:missions!missions_deal_id_fkey(id)
        `)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      const { data, error } = await query;

      if (error) {
        console.error('Error loading deals:', error);
      } else {
        setDeals(data as DealListItem[] || []);
      }
    } catch (error) {
      console.error('Error loading deals:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  // Écouter les triggers de refresh depuis le chat
  useRefreshTrigger('deals', loadDeals);

  // Get all unique badges and tags from deals
  const allBadges = useMemo(() => {
    const badgeSet = new Set<string>();
    deals.forEach(deal => {
      deal.badges?.forEach(b => badgeSet.add(b.badge));
    });
    return Array.from(badgeSet).sort();
  }, [deals]);

  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    deals.forEach(deal => {
      deal.tags?.forEach(t => tagSet.add(t.tag));
    });
    return Array.from(tagSet).sort();
  }, [deals]);

  // Filter deals based on search and filters
  const filteredDeals = useMemo(() => {
    return deals.filter(deal => {
      // Search filter
      if (searchTerm) {
        const search = searchTerm.toLowerCase();
        const matchesTitle = deal.title.toLowerCase().includes(search);
        const matchesClient = deal.client?.nom.toLowerCase().includes(search);
        if (!matchesTitle && !matchesClient) return false;
      }

      // Status filter
      if (filterStatus.length > 0 && !filterStatus.includes(deal.status)) {
        return false;
      }

      // Badge filter
      if (filterBadges.length > 0) {
        const dealBadges = deal.badges?.map(b => b.badge) || [];
        const hasAllBadges = filterBadges.every(badge => dealBadges.includes(badge));
        if (!hasAllBadges) return false;
      }

      // Tag filter
      if (filterTags.length > 0) {
        const dealTags = deal.tags?.map(t => t.tag) || [];
        const hasAllTags = filterTags.every(tag => dealTags.includes(tag));
        if (!hasAllTags) return false;
      }

      return true;
    });
  }, [deals, searchTerm, filterStatus, filterBadges, filterTags]);

  function toggleStatusFilter(status: string) {
    setFilterStatus(prev =>
      prev.includes(status)
        ? prev.filter(s => s !== status)
        : [...prev, status]
    );
  }

  function toggleBadgeFilter(badge: string) {
    setFilterBadges(prev =>
      prev.includes(badge)
        ? prev.filter(b => b !== badge)
        : [...prev, badge]
    );
  }

  function toggleTagFilter(tag: string) {
    setFilterTags(prev =>
      prev.includes(tag)
        ? prev.filter(t => t !== tag)
        : [...prev, tag]
    );
  }

  function clearFilters() {
    setSearchTerm('');
    setFilterStatus([]);
    setFilterBadges([]);
    setFilterTags([]);
  }

  const activeFiltersCount = filterStatus.length + filterBadges.length + filterTags.length + (searchTerm ? 1 : 0);

  function handleNewDeal() {
    openTab({
      type: 'new-deal',
      path: '/deals/new',
      title: 'Nouveau Deal',
    });
  }

  function toggleViewMode(mode: ViewMode) {
    setViewMode(mode);
    localStorage.setItem('deals-view-mode', mode);
  }

  async function handleStatusChange(dealId: string, newStatus: string) {
    try {
      const res = await fetch(`/api/deals/${dealId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) {
        const error = await res.json();
        notify(error.error || 'Erreur lors du changement de statut', 'error');
        return;
      }

      await loadDeals();
    } catch (error) {
      console.error('Error updating status:', error);
      notify('Erreur lors du changement de statut');
    }
  }

  function handleDealClick(deal: DealListItem) {
    openTab({
      type: 'deal',
      path: `/deals/${deal.id}`,
      title: deal.title,
      entityId: deal.id,
    });
  }

  const formatDate = formatShortDate;

  const symbol = getCurrencySymbol(currency);
  const amountOf = (d: DealListItem) => Number(d.final_amount || d.estimated_amount || 0);
  const chip = (active: boolean) =>
    `h-8 rounded-full border px-3 text-[13px] font-medium transition-colors ${
      active ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground hover:text-foreground'
    }`;

  function renderTable(rows: DealListItem[]) {
    const total = rows.reduce((sum, d) => sum + amountOf(d), 0);
    return (
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Deal</TableHead>
            <TableHead className="w-[24%]">Client</TableHead>
            <TableHead className="w-32 text-center">Statut</TableHead>
            <TableHead className="w-32 text-right">Montant HT</TableHead>
            <TableHead className="w-24 text-right">Créé le</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((deal) => {
            const status = DEAL_STATUSES[deal.status];
            const extras = [...(deal.badges?.map((b) => b.badge) ?? []), ...(deal.tags?.map((t) => t.tag) ?? [])].join(' · ');
            return (
              <TableRow key={deal.id} onClick={() => handleDealClick(deal)} className="cursor-pointer">
                <TableCell>
                  <TitleCell title={deal.title} service={deal.service_type} subtitle={extras || undefined} />
                </TableCell>
                <TableCell>
                  <NameAvatar name={deal.client?.nom} />
                </TableCell>
                <StatusMenuCell
                  tone={status?.tone ?? 'draft'}
                  label={status?.label ?? deal.status}
                  options={dealStatusOptions(deal.status)}
                  onSelect={async (to) => {
                    const linked = (deal as { missions?: unknown }).missions; // objet (1 mission par deal) ou tableau
                    const hasMission = Array.isArray(linked) ? linked.length > 0 : !!linked;
                    if (await changeDealStatus({ id: deal.id, status: deal.status, hasMission }, to)) await loadDeals();
                  }}
                />
                <TableCell className="text-right tabular-nums">{formatMoney(amountOf(deal) || null, symbol)}</TableCell>
                <TableCell className="text-right text-muted-foreground">{formatDate(deal.created_at)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        <TableFooter className="bg-transparent">
          <TableRow className="hover:bg-transparent">
            <TableCell className="h-11" colSpan={3} />
            <TableCell className="h-11 text-right font-semibold tabular-nums">{formatMoney(total, symbol)}</TableCell>
            <TableCell className="h-11" />
          </TableRow>
        </TableFooter>
      </Table>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Deals</h1>
            {!loading && (
              <p className="text-sm text-muted-foreground">
                {filteredDeals.length} deal{filteredDeals.length > 1 ? 's' : ''} ·{' '}
                {formatMoney(filteredDeals.reduce((sum, d) => sum + amountOf(d), 0), symbol)} HT
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Rechercher un deal"
              placeholder="Rechercher un deal ou un client"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-9 w-64 rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {viewMode === 'list' && <GroupToggle grouped={grouped} onChange={setGrouped} />}
            <div role="group" aria-label="Vue" className="inline-flex rounded-lg border border-border bg-muted p-0.5">
              {(['list', 'kanban'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={viewMode === mode}
                  onClick={() => toggleViewMode(mode)}
                  className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${
                    viewMode === mode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {mode === 'list' ? 'Liste' : 'Kanban'}
                </button>
              ))}
            </div>
            <Button onClick={handleNewDeal}>+ Nouveau deal</Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(DEAL_STATUSES).map(([status, def]) => (
            <button key={status} type="button" aria-pressed={filterStatus.includes(status)} onClick={() => toggleStatusFilter(status)} className={chip(filterStatus.includes(status))}>
              {def.label}
            </button>
          ))}
          {allBadges.map((badge) => (
            <button key={`b-${badge}`} type="button" aria-pressed={filterBadges.includes(badge)} onClick={() => toggleBadgeFilter(badge)} className={chip(filterBadges.includes(badge))}>
              {badge}
            </button>
          ))}
          {allTags.map((tag) => (
            <button key={`t-${tag}`} type="button" aria-pressed={filterTags.includes(tag)} onClick={() => toggleTagFilter(tag)} className={chip(filterTags.includes(tag))}>
              # {tag}
            </button>
          ))}
          {activeFiltersCount > 0 && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Réinitialiser
            </Button>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Chargement…</div>
        ) : viewMode === 'kanban' ? (
          <DealKanbanView deals={filteredDeals} onDealClick={handleDealClick} onStatusChange={handleStatusChange} />
        ) : filteredDeals.length === 0 ? (
          <ListCard className="p-8 text-center text-muted-foreground">
            {deals.length === 0 ? 'Aucun deal trouvé' : 'Aucun deal ne correspond aux filtres'}
          </ListCard>
        ) : grouped ? (
          groupByStatus(filteredDeals, (d) => d.status, Object.keys(DEAL_STATUSES)).map((group) => {
            const def = DEAL_STATUSES[group.status];
            return (
              <TableGroup key={group.status || 'other'} label={def?.label ?? 'Autres'} tone={def?.tone ?? 'draft'} count={group.rows.length}>
                {renderTable(group.rows)}
              </TableGroup>
            );
          })
        ) : (
          <ListCard>{renderTable(filteredDeals)}</ListCard>
        )}
      </div>
    </div>
  );
}
