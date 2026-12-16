'use client';

import { useEffect, useState, useCallback } from 'react';
import { notify } from '@/lib/ui/dialogs';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableFooter, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { StatusMenuCell } from '@/components/ui/status-menu-cell';
import { changeMissionStatus, missionStatusOptions } from '@/lib/missions/status-flow';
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
import { MissionKanbanView } from '@/components/missions/MissionKanbanView';
import { getCurrencySymbol } from '@/lib/utils/currency';
import type { MissionListItem } from '@/lib/missions';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { MISSION_STATUSES } from '@/lib/constants/statuses';

type ViewMode = 'list' | 'kanban';

export function MissionsListTab() {
  const { openTab } = useTabsStore();
  const [missions, setMissions] = useState<MissionListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterVerifolio, setFilterVerifolio] = useState<string>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [currency, setCurrency] = useState<string>(DEFAULT_CURRENCY);
  const [grouped, setGrouped] = useGroupedView('missions-grouped');

  // Load view mode from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem('missions-view-mode');
    if (saved === 'list' || saved === 'kanban') {
      setViewMode(saved);
    }
  }, []);

  useEffect(() => {
    loadMissions();
    loadCurrency();
  }, [filterStatus, filterVerifolio]);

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

  const loadMissions = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();

      let query = supabase
        .from('missions')
        .select(`
          *,
          client:clients(id, nom),
          deal:deals!missions_deal_id_fkey(id, title),
          badges:mission_badges(*)
        `)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (filterStatus !== 'all') {
        query = query.eq('status', filterStatus);
      }

      if (filterVerifolio !== 'all') {
        query = query.eq('visible_on_verifolio', filterVerifolio === 'true');
      }

      const { data, error } = await query;

      if (error) {
        console.error('Error loading missions:', error);
      } else {
        setMissions(data as MissionListItem[] || []);
      }
    } catch (error) {
      console.error('Error loading missions:', error);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterVerifolio]);

  // Écouter les triggers de refresh depuis le chat
  useRefreshTrigger('missions', loadMissions);

  function handleNewMission() {
    openTab({
      type: 'new-mission',
      path: '/missions/new',
      title: 'Nouvelle mission',
    });
  }

  function handleMissionClick(mission: MissionListItem) {
    openTab({
      type: 'mission',
      path: `/missions/${mission.id}`,
      title: mission.title,
      entityId: mission.id,
    });
  }

  function toggleViewMode(mode: ViewMode) {
    setViewMode(mode);
    localStorage.setItem('missions-view-mode', mode);
  }

  async function handleStatusChange(missionId: string, newStatus: string) {
    try {
      const res = await fetch(`/api/missions/${missionId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) {
        const error = await res.json();
        notify(error.error || 'Erreur lors du changement de statut', 'error');
        return;
      }

      await loadMissions();
    } catch (error) {
      console.error('Error updating status:', error);
      notify('Erreur lors du changement de statut');
    }
  }

  const formatDate = formatShortDate;

  const symbol = getCurrencySymbol(currency);
  const amountOf = (m: MissionListItem) => Number(m.final_amount || m.estimated_amount || 0);
  const totalAll = missions.reduce((sum, m) => sum + amountOf(m), 0);

  function renderTable(rows: MissionListItem[], withTotal: boolean) {
    const total = rows.reduce((sum, m) => sum + amountOf(m), 0);
    return (
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Mission</TableHead>
            <TableHead className="w-[24%]">Client</TableHead>
            <TableHead className="w-32 text-center">Statut</TableHead>
            <TableHead className="w-32 text-right">Montant HT</TableHead>
            <TableHead className="w-24 text-right">Début</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((mission) => {
            const status = MISSION_STATUSES[mission.status];
            const dealTitle = mission.deal?.title && mission.deal.title !== mission.title ? mission.deal.title : null;
            const badges = mission.badges?.map((b) => b.badge).join(' · ');
            return (
              <TableRow key={mission.id} onClick={() => handleMissionClick(mission)} className="cursor-pointer">
                <TableCell>
                  <TitleCell
                    title={mission.title}
                    service={mission.service_type}
                    subtitle={[dealTitle, badges].filter(Boolean).join(' · ') || undefined}
                  />
                </TableCell>
                <TableCell>
                  <NameAvatar name={mission.client?.nom} />
                </TableCell>
                <StatusMenuCell
                  tone={status?.tone ?? 'draft'}
                  label={status?.label ?? mission.status}
                  options={missionStatusOptions(mission.status)}
                  onSelect={async (to) => {
                    if (await changeMissionStatus({ id: mission.id, title: mission.title }, to)) await loadMissions();
                  }}
                />
                <TableCell className="text-right tabular-nums">{formatMoney(amountOf(mission) || null, symbol)}</TableCell>
                <TableCell className="text-right text-muted-foreground">
                  {mission.started_at ? formatDate(mission.started_at) : '—'}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        {withTotal && (
          <TableFooter className="bg-transparent">
            <TableRow className="hover:bg-transparent">
              <TableCell className="h-11" colSpan={3} />
              <TableCell className="h-11 text-right font-semibold tabular-nums">{formatMoney(total, symbol)}</TableCell>
              <TableCell className="h-11" />
            </TableRow>
          </TableFooter>
        )}
      </Table>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Missions</h1>
            {!loading && (
              <p className="text-sm text-muted-foreground">
                {missions.length} mission{missions.length > 1 ? 's' : ''} · {formatMoney(totalAll, symbol)} HT
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Statut"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
            >
              <option value="all">Tous les statuts</option>
              {Object.entries(MISSION_STATUSES).map(([value, def]) => (
                <option key={value} value={value}>{def.label}</option>
              ))}
            </select>
            <select
              aria-label="Visibilité Verifolio"
              value={filterVerifolio}
              onChange={(e) => setFilterVerifolio(e.target.value)}
              className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
            >
              <option value="all">Verifolio : tous</option>
              <option value="true">Visible sur Verifolio</option>
              <option value="false">Non visible</option>
            </select>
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
            <Button onClick={handleNewMission}>+ Nouvelle mission</Button>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Chargement…</div>
        ) : viewMode === 'kanban' ? (
          <MissionKanbanView
            missions={missions}
            onMissionClick={handleMissionClick}
            onStatusChange={handleStatusChange}
          />
        ) : missions.length === 0 ? (
          <ListCard className="p-8 text-center text-muted-foreground">Aucune mission trouvée</ListCard>
        ) : grouped ? (
          groupByStatus(missions, (m) => m.status, Object.keys(MISSION_STATUSES)).map((group) => {
            const def = MISSION_STATUSES[group.status];
            return (
              <TableGroup key={group.status || 'other'} label={def?.label ?? 'Autres'} tone={def?.tone ?? 'draft'} count={group.rows.length}>
                {renderTable(group.rows, true)}
              </TableGroup>
            );
          })
        ) : (
          <ListCard>{renderTable(missions, true)}</ListCard>
        )}
      </div>
    </div>
  );
}
