'use client';

import { useEffect } from 'react';
import { pathToTabConfig } from '@/lib/types/tabs';
import { useTabsStore } from '@/lib/stores/tabs-store';

import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { Sidebar } from '@/components/layout/Sidebar';
import { TabsContainer } from '@/components/layout/TabsContainer';
import { ActivityHistoryPanel } from '@/components/activity/ActivityHistoryPanel';
import { ContextualChat } from '@/components/chat/ContextualChat';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { MobileSidebarDrawer } from '@/components/layout/MobileSidebarDrawer';
import { MobileChatModal } from '@/components/chat/MobileChatModal';
import { FloatingChatButton } from '@/components/chat/FloatingChatButton';
import { CommandPalette } from '@/components/search/CommandPalette';

export function DashboardLayoutClient() {
  const isMobile = useIsMobile();

  // Une adresse directe (ex. /missions/123, lien partagé ou favori) ouvre l'onglet correspondant,
  // puis l'adresse revient à « / » : l'app fonctionne par onglets, pas par pages.
  useEffect(() => {
    const { pathname, search } = window.location;
    if (pathname === '/' || pathname === '/dashboard') return;
    const { openTab } = useTabsStore.getState();
    // Retours OAuth (Google Agenda / Gmail) : l'écran Intégrations lit ces paramètres dans l'adresse
    if (pathname.startsWith('/settings')) {
      const params = new URLSearchParams(search);
      if (!params.get('section') && [...params.keys()].some((k) => k.startsWith('calendar_') || k.startsWith('gmail_'))) {
        params.set('section', 'integrations');
      }
      const query = params.toString();
      openTab({ type: 'settings', path: `${pathname}${query ? `?${query}` : ''}`, title: 'Paramètres' }, true);
      return;
    }
    const config = pathToTabConfig(pathname + search) ?? pathToTabConfig(pathname);
    if (config) openTab(config, true);
    window.history.replaceState(null, '', '/');
  }, []);

  if (isMobile) {
    return (
      <div className="flex flex-col h-[100dvh] bg-sidebar">
        <MobileHeader />
        <main className="flex-1 overflow-hidden">
          <TabsContainer />
        </main>
        <MobileSidebarDrawer />
        <MobileChatModal />
        <FloatingChatButton />
        <CommandPalette />
      </div>
    );
  }

  // Desktop layout
  return (
    <div className="flex h-screen bg-sidebar">
      <Sidebar />
      <div className="flex min-w-0 flex-1 py-2 pr-2">
        <TabsContainer className="overflow-hidden rounded-xl border border-border shadow-sm" />
      </div>
      <ActivityHistoryPanel />
      <ContextualChat />
      <CommandPalette />
    </div>
  );
}
