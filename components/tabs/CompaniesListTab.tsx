'use client';

import { useEffect, useState, useMemo } from 'react';
import { Mail, Phone } from 'lucide-react';
import { Button } from '@/components/ui';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import {
  GroupToggle,
  InitialsAvatar,
  ListCard,
  StatusCell,
  TableGroup,
  TitleCell,
  useGroupedView,
} from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { createClient } from '@/lib/supabase/client';
import type { StatusTone } from '@/lib/constants/statuses';

interface Company {
  id: string;
  nom: string;
  type: string;
  email: string | null;
  telephone: string | null;
  is_client: boolean;
  is_supplier: boolean;
  vat_enabled: boolean;
  logo_url: string | null;
  activeDealsCount?: number;
  activeMissionsCount?: number;
}

type TabId = 'clients' | 'suppliers';
type FilterType = 'all' | 'particulier' | 'entreprise';
type FilterActivity = 'all' | 'active-deals' | 'active-missions';

interface CompaniesListTabProps {
  initialTab?: TabId;
}

/** Logo de l'entreprise s'il existe et se charge, sinon ses initiales */
function CompanyAvatar({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!logoUrl || failed) return <InitialsAvatar name={name} />;
  return (
    <span className="flex h-7 w-7 flex-none items-center justify-center overflow-hidden rounded-full border border-border bg-card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoUrl} alt="" className="h-full w-full object-contain p-0.5" onError={() => setFailed(true)} />
    </span>
  );
}

function relationOf(company: Company): { label: string; tone: StatusTone } {
  if (company.is_client && company.is_supplier) return { label: 'Client & Fournisseur', tone: 'done' };
  if (company.is_client) return { label: 'Client', tone: 'sent' };
  return { label: 'Fournisseur', tone: 'progress' };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n > 1 ? 's' : ''}`;
}

const TYPE_GROUPS: { type: string; label: string; tone: StatusTone }[] = [
  { type: 'entreprise', label: 'Entreprises', tone: 'sent' },
  { type: 'particulier', label: 'Particuliers', tone: 'internal' },
];

export function CompaniesListTab({ initialTab }: CompaniesListTabProps) {
  const { openTab } = useTabsStore();

  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>(initialTab || 'clients');
  const [grouped, setGrouped] = useGroupedView('companies-grouped', false);

  // Search and filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [filterActivity, setFilterActivity] = useState<FilterActivity>('all');

  useEffect(() => {
    loadCompanies();
  }, []);

  async function loadCompanies() {
    setLoading(true);
    try {
      const supabase = createClient();

      // Load companies
      const res = await fetch('/api/companies');
      let companiesData: Company[] = [];
      if (res.ok) {
        const data = await res.json();
        companiesData = data.data || [];
      }

      // Load deals and missions counts in parallel
      const [dealsRes, missionsRes] = await Promise.all([
        supabase
          .from('deals')
          .select('client_id')
          .is('deleted_at', null)
          .not('status', 'in', '("gagne","perdu","archive")'),
        supabase
          .from('missions')
          .select('client_id')
          .is('deleted_at', null)
          .not('status', 'in', '("cloture","annule")'),
      ]);

      // Count deals per company
      const dealsCountMap = new Map<string, number>();
      if (dealsRes.data) {
        for (const deal of dealsRes.data) {
          if (deal.client_id) {
            dealsCountMap.set(deal.client_id, (dealsCountMap.get(deal.client_id) || 0) + 1);
          }
        }
      }

      // Count missions per company
      const missionsCountMap = new Map<string, number>();
      if (missionsRes.data) {
        for (const mission of missionsRes.data) {
          if (mission.client_id) {
            missionsCountMap.set(mission.client_id, (missionsCountMap.get(mission.client_id) || 0) + 1);
          }
        }
      }

      // Enrich companies with counts
      setCompanies(companiesData.map(c => ({
        ...c,
        activeDealsCount: dealsCountMap.get(c.id) || 0,
        activeMissionsCount: missionsCountMap.get(c.id) || 0,
      })));
    } catch (error) {
      console.error('Error loading companies:', error);
    } finally {
      setLoading(false);
    }
  }

  const handleTabChange = (tab: TabId) => {
    setActiveTab(tab);
  };

  const handleRowClick = (company: Company) => {
    // Always use client detail tab since it's the same entity
    openTab({
      type: 'client',
      path: `/clients/${company.id}`,
      title: company.nom,
      entityId: company.id,
    }, false);
  };

  const handleNewCompany = () => {
    openTab({
      type: 'new-company',
      path: '/companies/new',
      title: 'Nouveau',
    }, false);
  };

  // Filter companies based on active tab, search and filters
  const filteredCompanies = useMemo(() => {
    return companies.filter(company => {
      // Tab filter (clients vs suppliers)
      if (activeTab === 'clients' && !company.is_client) return false;
      if (activeTab === 'suppliers' && !company.is_supplier) return false;

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = company.nom.toLowerCase().includes(query);
        const matchesEmail = company.email?.toLowerCase().includes(query);
        if (!matchesName && !matchesEmail) return false;
      }

      // Type filter
      if (filterType !== 'all' && company.type !== filterType) {
        return false;
      }

      // Activity filter
      if (filterActivity === 'active-deals' && (company.activeDealsCount || 0) === 0) {
        return false;
      }
      if (filterActivity === 'active-missions' && (company.activeMissionsCount || 0) === 0) {
        return false;
      }

      return true;
    });
  }, [companies, activeTab, searchQuery, filterType, filterActivity]);

  const tabs = [
    { id: 'clients' as TabId, label: 'Clients', count: companies.filter(c => c.is_client).length },
    { id: 'suppliers' as TabId, label: 'Fournisseurs', count: companies.filter(c => c.is_supplier).length },
  ];

  const noun = activeTab === 'clients' ? 'client' : 'fournisseur';
  const tabCount = tabs.find((t) => t.id === activeTab)?.count ?? 0;
  const isFiltered = Boolean(searchQuery) || filterType !== 'all' || filterActivity !== 'all';

  const groups = TYPE_GROUPS.map((g) => ({
    ...g,
    rows: filteredCompanies.filter((c) => c.type === g.type),
  }));
  const otherRows = filteredCompanies.filter((c) => !TYPE_GROUPS.some((g) => g.type === c.type));
  if (otherRows.length) groups.push({ type: '', label: 'Autres', tone: 'draft', rows: otherRows });

  function renderTable(rows: Company[]) {
    return (
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Nom</TableHead>
            <TableHead className="w-28">Type</TableHead>
            <TableHead className="w-[18%]">Activité</TableHead>
            <TableHead className="w-[24%]">Coordonnées</TableHead>
            <TableHead className="w-40 text-center">Statut</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((company) => {
            const relation = relationOf(company);
            const deals = company.activeDealsCount || 0;
            const missions = company.activeMissionsCount || 0;
            const activity = [
              deals > 0 ? plural(deals, 'deal') : null,
              missions > 0 ? plural(missions, 'mission') : null,
            ].filter(Boolean).join(' · ');
            return (
              <TableRow key={company.id} onClick={() => handleRowClick(company)} className="cursor-pointer">
                <TableCell>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CompanyAvatar name={company.nom} logoUrl={company.logo_url} />
                    <TitleCell title={company.nom} />
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {company.type === 'entreprise' ? 'Entreprise' : 'Particulier'}
                </TableCell>
                <TableCell className="truncate text-[13px] text-muted-foreground">{activity || '—'}</TableCell>
                <TableCell>
                  <div className="flex min-w-0 flex-col gap-0.5 text-[13px] text-muted-foreground">
                    {company.email && (
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                        <span className="truncate" title={company.email}>{company.email}</span>
                      </span>
                    )}
                    {company.telephone && (
                      <span className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                        <span className="tabular-nums">{company.telephone}</span>
                      </span>
                    )}
                    {!company.email && !company.telephone && <span>—</span>}
                  </div>
                </TableCell>
                <StatusCell tone={relation.tone} label={relation.label} className="w-40" />
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  }

  const selectClass = 'h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground';

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Entreprises</h1>
            {!loading && (
              <p className="text-sm text-muted-foreground">
                {plural(tabCount, noun)}
                {isFiltered && ` · ${filteredCompanies.length} trouvé${filteredCompanies.length > 1 ? 's' : ''}`}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Rechercher par nom ou e-mail"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher…"
              className="h-9 w-56 rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground"
            />
            <select
              aria-label="Type"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as FilterType)}
              className={selectClass}
            >
              <option value="all">Tous les types</option>
              <option value="entreprise">Entreprises</option>
              <option value="particulier">Particuliers</option>
            </select>
            <select
              aria-label="Activité"
              value={filterActivity}
              onChange={(e) => setFilterActivity(e.target.value as FilterActivity)}
              className={selectClass}
            >
              <option value="all">Toute activité</option>
              <option value="active-deals">Deals actifs</option>
              <option value="active-missions">Missions actives</option>
            </select>
            <GroupToggle grouped={grouped} onChange={setGrouped} groupedLabel="Par type" />
            <Button onClick={handleNewCompany}>+ Nouveau</Button>
          </div>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Clients ou fournisseurs" className="-mt-2 inline-flex w-fit rounded-lg border border-border bg-muted p-0.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${
                activeTab === tab.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
              <span className="ml-1.5 text-muted-foreground">{tab.count}</span>
            </button>
          ))}
        </div>

        {/* Content */}
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Chargement…</div>
        ) : filteredCompanies.length === 0 ? (
          isFiltered ? (
            <ListCard className="p-8 text-center text-muted-foreground">
              Aucun {noun} ne correspond aux filtres
            </ListCard>
          ) : (
            <ListCard className="flex flex-col items-center gap-4 p-8 text-center text-muted-foreground">
              <p>{activeTab === 'clients' ? 'Aucun client pour le moment' : 'Aucun fournisseur pour le moment'}</p>
              <Button variant="secondary" onClick={handleNewCompany}>
                {activeTab === 'clients' ? 'Créer votre premier client' : 'Ajouter un fournisseur'}
              </Button>
            </ListCard>
          )
        ) : grouped ? (
          groups
            .filter((g) => g.rows.length > 0)
            .map((group) => (
              <TableGroup key={group.type || 'other'} label={group.label} tone={group.tone} count={group.rows.length}>
                {renderTable(group.rows)}
              </TableGroup>
            ))
        ) : (
          <ListCard>{renderTable(filteredCompanies)}</ListCard>
        )}
      </div>
    </div>
  );
}
