'use client';

import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useTabsStore } from '@/lib/stores/tabs-store';
import type { TabType } from '@/lib/types/tabs';
import { useTheme } from 'next-themes';
import { useState, useEffect } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { SettingsCompletionWidget } from '@/components/settings/SettingsCompletionWidget';
import { DEFAULT_HIDDEN_MENUS, MENU_VISIBILITY_EVENT } from '@/lib/navigation/sidebar-menu';

interface NavItem {
  type: TabType;
  path: string;
  title: string;
  icon: React.ReactNode;
  iconColor: string;
}

const navItems: NavItem[] = [
  {
    type: 'dashboard',
    path: '/',
    title: 'Dashboard',
    iconColor: 'text-blue-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
      </svg>
    ),
  },
  {
    type: 'companies',
    path: '/companies',
    title: 'Entreprises',
    iconColor: 'text-violet-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
  },
  {
    type: 'contacts',
    path: '/contacts',
    title: 'Contacts',
    iconColor: 'text-cyan-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    ),
  },
  {
    type: 'deals',
    path: '/deals',
    title: 'Deals',
    iconColor: 'text-emerald-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    type: 'missions',
    path: '/missions',
    title: 'Missions',
    iconColor: 'text-orange-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    type: 'reviews',
    path: '/reviews',
    title: 'Reviews',
    iconColor: 'text-amber-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
      </svg>
    ),
  },
  {
    type: 'documents',
    path: '/documents',
    title: 'Documents',
    iconColor: 'text-pink-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    type: 'treasury',
    path: '/treasury',
    title: 'Trésorerie',
    iconColor: 'text-emerald-600',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
      </svg>
    ),
  },
  {
    type: 'subscriptions',
    path: '/subscriptions',
    title: 'Abonnements',
    iconColor: 'text-purple-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
    ),
  },
  {
    type: 'todos',
    path: '/todos',
    title: 'Todos',
    iconColor: 'text-indigo-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
      </svg>
    ),
  },
  {
    type: 'notes',
    path: '/notes',
    title: 'Notes',
    iconColor: 'text-yellow-500',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
      </svg>
    ),
  },
];

export function Sidebar() {
  const router = useRouter();
  const { tabs, activeTabId, openTab, sidebarCollapsed, toggleSidebar } = useTabsStore();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Menus cachés (Paramètres → Navigation)
  const [hiddenMenus, setHiddenMenus] = useState<string[]>(DEFAULT_HIDDEN_MENUS);
  useEffect(() => {
    const load = () => {
      fetch('/api/navigation/visibility')
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (Array.isArray(json?.hidden)) setHiddenMenus(json.hidden);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener(MENU_VISIBILITY_EVENT, load);
    return () => window.removeEventListener(MENU_VISIBILITY_EVENT, load);
  }, []);

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const handleNavClick = (
    e: React.MouseEvent,
    item: NavItem
  ) => {
    e.preventDefault();
    // Ctrl/Cmd + click ou double-click = permanent
    const permanent = e.ctrlKey || e.metaKey;
    openTab({ type: item.type, path: item.path, title: item.title }, permanent);
  };

  const handleNavDoubleClick = (item: NavItem) => {
    openTab({ type: item.type, path: item.path, title: item.title }, true);
  };

  // Déterminer quel item est actif basé sur l'onglet actif
  const activeTab = tabs.find((t) => t.id === activeTabId);
  const getIsActive = (item: NavItem): boolean => {
    if (!activeTab) return false;
    if (item.type === 'dashboard') {
      return activeTab.type === 'dashboard';
    }
    // Pour les listes, vérifier si l'onglet actif est du même type ou un sous-type
    const typeMap: Record<string, string[]> = {
      companies: [
        'companies', 'new-company', 'edit-company',
        'clients', 'client', 'new-client', 'edit-client',
        'suppliers', 'supplier', 'new-supplier', 'edit-supplier',
        'supplier-consultations', 'supplier-consultation', 'new-supplier-consultation',
        'supplier-quotes', 'supplier-quote', 'new-supplier-quote',
        'supplier-invoices', 'supplier-invoice', 'new-supplier-invoice',
      ],
      contacts: ['contacts', 'contact', 'new-contact', 'edit-contact'],
      deals: ['deals', 'deal', 'new-deal', 'edit-deal'],
      missions: ['missions', 'mission', 'new-mission', 'edit-mission'],
      reviews: ['reviews', 'review', 'review-request', 'new-review-request'],
      documents: [
        'documents', 'quotes', 'quote', 'new-quote', 'edit-quote',
        'invoices', 'invoice', 'new-invoice', 'edit-invoice',
        'proposals', 'proposal', 'new-proposal', 'edit-proposal', 'proposal-templates', 'edit-proposal-template',
        'briefs', 'brief', 'new-brief', 'edit-brief', 'brief-templates', 'edit-brief-template',
        'expenses', 'expense', 'new-expense',
      ],
      treasury: ['treasury'],
      subscriptions: ['subscriptions'],
      todos: ['todos', 'todo', 'new-todo'],
    };
    return typeMap[item.type]?.includes(activeTab.type) || false;
  };

  return (
    <aside
      className={`
        ${sidebarCollapsed ? 'w-14' : 'w-64'}
        bg-sidebar text-sidebar-foreground flex flex-col
        transition-all duration-200 ease-in-out
      `}
    >
      {/* Logo */}
      <div className={`h-16 flex items-center ${sidebarCollapsed ? 'px-3 justify-center' : 'px-6'}`}>
        <button
          onClick={(e) => handleNavClick(e, navItems[0])}
          className="text-xl font-bold text-foreground hover:text-primary transition-colors"
          title={sidebarCollapsed ? 'Verifolio' : undefined}
        >
          {sidebarCollapsed ? 'V' : 'Verifolio'}
        </button>
      </div>

      {/* Navigation */}
      <nav className={`flex-1 py-4 space-y-1 ${sidebarCollapsed ? 'px-2' : 'px-4'}`}>
        {navItems.filter((item) => !hiddenMenus.includes(item.type)).map((item) => {
          const isActive = getIsActive(item);

          return (
            <button
              key={item.path}
              onClick={(e) => handleNavClick(e, item)}
              onDoubleClick={() => handleNavDoubleClick(item)}
              title={sidebarCollapsed ? item.title : undefined}
              className={`
                w-full flex items-center rounded-lg text-sm font-medium
                transition-colors duration-150 text-left
                ${sidebarCollapsed ? 'justify-center px-2 py-2' : 'gap-3 px-3 py-2'}
                ${isActive
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold'
                  : 'text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/5'
                }
              `}
            >
              <span className={item.iconColor}>{item.icon}</span>
              {!sidebarCollapsed && item.title}
            </button>
          );
        })}
      </nav>

      {/* Hint - only when expanded */}
      {!sidebarCollapsed && (
        <div className="px-4 py-2 text-xs text-muted-foreground">
          Double-clic = onglet permanent
        </div>
      )}

      {/* Settings Completion Widget */}
      <div className={`${sidebarCollapsed ? 'px-2' : 'px-4'} py-2`}>
        <SettingsCompletionWidget collapsed={sidebarCollapsed} />
      </div>

      {/* User section */}
      <div className={`border-t border-border space-y-1 ${sidebarCollapsed ? 'p-2' : 'p-4'}`}>
        {/* Settings Dropdown Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              title={sidebarCollapsed ? 'Paramètres' : undefined}
              className={`w-full flex items-center rounded-lg text-sm transition-colors ${
                sidebarCollapsed ? 'justify-center px-2 py-2' : 'gap-3 px-3 py-2'
              } ${
                activeTab?.type === 'settings'
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              {!sidebarCollapsed && 'Paramètres'}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="end" className="w-56">
            {/* Profil */}
            <DropdownMenuItem
              onClick={() => openTab({ type: 'settings', path: '/settings?section=profile', title: 'Profil' }, true)}
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              Profil
            </DropdownMenuItem>

            {/* Entreprise - Submenu */}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
                Entreprise
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem
                  onClick={() => openTab({ type: 'settings', path: '/settings?section=entreprise&tab=infos', title: 'Entreprise' }, true)}
                >
                  Infos
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => openTab({ type: 'settings', path: '/settings?section=entreprise&tab=activities', title: 'Mes activités' }, true)}
                >
                  Mes activités
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => openTab({ type: 'settings', path: '/settings?section=entreprise&tab=fields', title: 'Champs personnalisés' }, true)}
                >
                  Champs personnalisés
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            {/* Emails */}
            <DropdownMenuItem
              onClick={() => openTab({ type: 'settings', path: '/settings?section=email', title: 'Emails' }, true)}
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              Emails
            </DropdownMenuItem>

            {/* Templates - Submenu */}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Templates
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem
                  onClick={() => openTab({ type: 'settings', path: '/settings?section=templates&tab=documents', title: 'Templates documents' }, true)}
                >
                  Factures / Devis
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => openTab({ type: 'settings', path: '/settings?section=templates&tab=proposals', title: 'Templates propositions' }, true)}
                >
                  Propositions
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => openTab({ type: 'settings', path: '/settings?section=templates&tab=briefs', title: 'Templates briefs' }, true)}
                >
                  Briefs
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => openTab({ type: 'settings', path: '/settings?section=templates&tab=reviews', title: 'Templates reviews' }, true)}
                >
                  Reviews
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            {/* Intégrations (Google : Gmail + Agenda) */}
            <DropdownMenuItem
              onClick={() => openTab({ type: 'settings', path: '/settings?section=integrations', title: 'Intégrations' }, true)}
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              Intégrations
            </DropdownMenuItem>

            {/* Mon Verifolio */}
            <DropdownMenuItem
              onClick={() => openTab({ type: 'settings', path: '/settings?section=verifolio', title: 'Mon Verifolio' }, true)}
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
              </svg>
              Mon Verifolio
            </DropdownMenuItem>

            {/* Navigation */}
            <DropdownMenuItem
              onClick={() => openTab({ type: 'settings', path: '/settings?section=navigation', title: 'Navigation' }, true)}
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
              Navigation
            </DropdownMenuItem>

            {/* Corbeille */}
            <DropdownMenuItem
              onClick={() => openTab({ type: 'settings', path: '/settings?section=trash', title: 'Corbeille' }, true)}
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              Corbeille
            </DropdownMenuItem>

            {/* Polices */}
            <DropdownMenuItem
              onClick={() => openTab({ type: 'settings', path: '/settings/fonts', title: 'Polices' }, true)}
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h8m-8 6h16" />
              </svg>
              Polices
            </DropdownMenuItem>

            {/* Styles Chat */}
            <DropdownMenuItem
              onClick={() => openTab({ type: 'settings', path: '/settings/chat-styles', title: 'Styles Chat' }, true)}
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
              Styles Chat
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            {/* Theme selector - Toggle style */}
            <DropdownMenuLabel className="text-xs text-muted-foreground">Thème</DropdownMenuLabel>
            {mounted && (
              <div className="px-2 py-1.5">
                <div
                  className="relative flex items-center h-9 rounded-full p-1 bg-muted"
                  style={{ width: '100%' }}
                >
                  {/* Sliding indicator */}
                  <span
                    className={`
                      absolute h-7 bg-background rounded-full shadow-sm transition-all duration-200
                      ${theme === 'light' ? 'left-1 w-[calc(33.33%-4px)]' : ''}
                      ${theme === 'dark' ? 'left-[calc(33.33%+2px)] w-[calc(33.33%-4px)]' : ''}
                      ${(!theme || theme === 'system') ? 'left-[calc(66.66%+2px)] w-[calc(33.33%-4px)]' : ''}
                    `}
                  />

                  {/* Light */}
                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    className={`
                      relative z-10 flex items-center justify-center gap-1.5 flex-1 h-7 rounded-full transition-colors duration-200 text-xs
                      ${theme === 'light' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}
                    `}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                    </svg>
                    <span className="hidden sm:inline">Clair</span>
                  </button>

                  {/* Dark */}
                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    className={`
                      relative z-10 flex items-center justify-center gap-1.5 flex-1 h-7 rounded-full transition-colors duration-200 text-xs
                      ${theme === 'dark' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}
                    `}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                    </svg>
                    <span className="hidden sm:inline">Sombre</span>
                  </button>

                  {/* System */}
                  <button
                    type="button"
                    onClick={() => setTheme('system')}
                    className={`
                      relative z-10 flex items-center justify-center gap-1.5 flex-1 h-7 rounded-full transition-colors duration-200 text-xs
                      ${(!theme || theme === 'system') ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}
                    `}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                    <span className="hidden sm:inline">Auto</span>
                  </button>
                </div>
              </div>
            )}

            <DropdownMenuSeparator />

            {/* Déconnexion */}
            <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Déconnexion
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Collapse/Expand button */}
        <button
          onClick={toggleSidebar}
          title={sidebarCollapsed ? 'Agrandir' : 'Réduire'}
          className={`w-full flex items-center rounded-lg text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors ${
            sidebarCollapsed ? 'justify-center px-2 py-2' : 'gap-3 px-3 py-2'
          }`}
        >
          <svg
            className={`w-5 h-5 transition-transform duration-200 ${sidebarCollapsed ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
          </svg>
          {!sidebarCollapsed && 'Réduire'}
        </button>
      </div>
    </aside>
  );
}
