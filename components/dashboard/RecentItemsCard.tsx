'use client';

import { useTabsStore } from '@/lib/stores/tabs-store';
import {
  Clock,
  FileText,
  Users,
  Handshake,
  Briefcase,
  Receipt,
  Star,
  ClipboardList,
  User,
  Truck,
} from 'lucide-react';

const DETAIL_TAB_TYPES = [
  'client',
  'deal',
  'mission',
  'quote',
  'invoice',
  'proposal',
  'brief',
  'review',
  'contact',
  'delivery-note',
];

const TYPE_CONFIG: Record<string, { icon: React.ReactNode; label: string }> = {
  client: { icon: <Users className="w-4 h-4" />, label: 'Client' },
  deal: { icon: <Handshake className="w-4 h-4" />, label: 'Deal' },
  mission: { icon: <Briefcase className="w-4 h-4" />, label: 'Mission' },
  quote: { icon: <FileText className="w-4 h-4" />, label: 'Devis' },
  invoice: { icon: <Receipt className="w-4 h-4" />, label: 'Facture' },
  proposal: { icon: <FileText className="w-4 h-4" />, label: 'Proposition' },
  brief: { icon: <ClipboardList className="w-4 h-4" />, label: 'Brief' },
  review: { icon: <Star className="w-4 h-4" />, label: 'Avis' },
  contact: { icon: <User className="w-4 h-4" />, label: 'Contact' },
  'delivery-note': { icon: <Truck className="w-4 h-4" />, label: 'Bon de livraison' },
};

export function RecentItemsCard() {
  const { tabs, setActiveTab } = useTabsStore();

  const recentItems = tabs
    .filter((tab) => DETAIL_TAB_TYPES.includes(tab.type) && tab.entityId)
    .sort((a, b) => (b.lastAccessedAt || 0) - (a.lastAccessedAt || 0))
    .slice(0, 6);

  const header = (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#676879]" />
      <Clock className="h-4 w-4 text-muted-foreground" />
      <h3 className="text-[15px] font-semibold text-foreground">Récent</h3>
    </div>
  );

  if (recentItems.length === 0) {
    return (
      <section className="flex flex-col gap-3">
        {header}
        <div className="rounded-xl border border-border bg-card px-5 py-4">
          <p className="text-sm text-muted-foreground">Aucun élément consulté récemment</p>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      {header}
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {recentItems.map((item) => {
          const config = TYPE_CONFIG[item.type] || {
            icon: <FileText className="w-4 h-4" />,
            label: item.type,
          };
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className="flex w-full items-center gap-3 px-5 py-3 text-left text-sm transition-colors hover:bg-muted/50"
            >
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-md bg-muted text-muted-foreground">
                {config.icon}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="truncate font-medium text-foreground">{item.title}</p>
                <p className="text-xs text-muted-foreground">{config.label}</p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
