'use client';

import { Calendar, Search } from 'lucide-react';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { useSearchStore } from '@/lib/stores/search-store';
import { Tab } from './Tab';
import { TodosDropdown } from './TodosDropdown';

export function TabsBar() {
  const { tabs, chatPanelOpen, toggleChatPanel, historyPanelOpen, toggleHistoryPanel, openTab } =
    useTabsStore();
  const { openSearch } = useSearchStore();

  const handleOpenCalendar = () => {
    openTab({
      type: 'calendar',
      path: '/calendar',
      title: 'Calendrier',
    });
  };

  return (
    <div className="flex items-center justify-between bg-background border-b border-border">
      {/* Tabs */}
      <div className="flex-1 flex items-center overflow-x-auto scrollbar-hide">
        {tabs.length === 0 ? (
          <div className="px-4 py-2 text-sm text-muted-foreground italic">
            Aucun onglet ouvert
          </div>
        ) : (
          tabs.map((tab) => <Tab key={tab.id} tab={tab} />)
        )}
      </div>

      {/* Right side buttons */}
      <div className="flex items-center">
        {/* Search button */}
        <button
          onClick={openSearch}
          className="flex items-center justify-center w-10 h-10 border-l border-border hover:bg-accent transition-colors text-muted-foreground"
          title="Rechercher (⌘K)"
        >
          <Search className="w-5 h-5" />
        </button>

        {/* Calendar button */}
        <button
          onClick={handleOpenCalendar}
          className="flex items-center justify-center w-10 h-10 border-l border-border hover:bg-accent transition-colors text-muted-foreground hover:text-blue-600"
          title="Ouvrir le calendrier"
        >
          <Calendar className="w-5 h-5" />
        </button>

        {/* Todos dropdown */}
        <TodosDropdown />

        {/* History toggle button */}
        <button
          onClick={toggleHistoryPanel}
          className={`
            flex items-center justify-center w-10 h-10 border-l border-border
            hover:bg-accent transition-colors
            ${historyPanelOpen ? 'bg-purple-500/10 text-purple-500 dark:text-purple-400' : 'text-muted-foreground'}
          `}
          title={historyPanelOpen ? "Fermer l'historique" : "Ouvrir l'historique"}
        >
          <svg
            className="w-5 h-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </button>

        {/* Chat toggle button */}
        <button
          onClick={toggleChatPanel}
          className={`
            flex items-center justify-center w-10 h-10 border-l border-border
            hover:bg-accent transition-colors
            ${chatPanelOpen ? 'bg-primary/10 text-primary' : 'text-muted-foreground'}
          `}
          title={chatPanelOpen ? 'Fermer le chat' : 'Ouvrir le chat'}
        >
          <svg
            className="w-5 h-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
