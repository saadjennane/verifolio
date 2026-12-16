'use client';

import { useState, useEffect, useCallback, useRef, useMemo, type ReactElement } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { useEditor, EditorContent, Node, mergeAttributes } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import Link from '@tiptap/extension-link';
import Youtube from '@tiptap/extension-youtube';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { toast } from 'sonner';
import { PROPOSAL_PRESETS } from '@/lib/proposals/presets';
import type { ProposalPresetId, ProposalVisualOptions } from '@/lib/proposals/presets/types';
import { PROPOSAL_STATUSES, STATUS_TONE_CLASSES } from '@/lib/constants/statuses';
import { STATUS_TONE_BAR } from '@/components/ui/list-kit';

// ============================================================================
// Custom TipTap Extensions
// ============================================================================

// Two-column block extension
const TwoColumns = Node.create({
  name: 'twoColumns',
  group: 'block',
  content: 'columnBlock columnBlock',

  parseHTML() {
    return [{ tag: 'div[data-type="two-columns"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'two-columns', class: 'two-columns-block' }), 0];
  },
});

const ColumnBlock = Node.create({
  name: 'columnBlock',
  group: 'block',
  content: 'block+',

  parseHTML() {
    return [{ tag: 'div[data-type="column"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'column', class: 'column-block' }), 0];
  },
});

// ============================================================================
// Types
// ============================================================================

interface Page {
  id: string;
  title: string;
  sort_order: number;
  is_visible: boolean;
  is_cover: boolean;
  content: TipTapContent;
}

interface ProposalDesignSettings {
  presetId: ProposalPresetId;
  primaryColor: string;
  accentColor: string;
  fontFamily: 'sans' | 'serif' | 'mono';
  visualOptions: ProposalVisualOptions;
}

interface TipTapContent {
  type: string;
  content?: TipTapNode[];
  attrs?: Record<string, unknown>;
}

interface TipTapNode {
  type: string;
  content?: TipTapNode[];
  attrs?: Record<string, unknown>;
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
}

interface Proposal {
  id: string;
  title: string;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REFUSED';
  deal?: { id: string; title: string };
  client?: { id: string; nom: string };
}

interface ProposalEditorTabProps {
  proposalId: string;
}

// ============================================================================
// Main Component
// ============================================================================

export function ProposalEditorTab({ proposalId }: ProposalEditorTabProps) {
  const { updateTabTitle, activeTabId } = useTabsStore();

  // Data state
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // UI state
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [reorderMode, setReorderMode] = useState(false);

  // Drag & drop state
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Save as template modal state
  const [showSaveAsTemplateModal, setShowSaveAsTemplateModal] = useState(false);

  // Design settings state
  const [designSettings, setDesignSettings] = useState<ProposalDesignSettings>({
    presetId: 'classic',
    primaryColor: '#1e293b',
    accentColor: '#3b82f6',
    fontFamily: 'sans',
    visualOptions: {
      showLogo: true,
      showLogoOnAllPages: false,
      showTableOfContents: false,
      showSectionNumbers: true,
      showPageNumbers: true,
      footerText: '',
      watermark: {
        enabled: false,
        text: 'BROUILLON',
        opacity: 10,
      },
    },
  });
  const [showDesignPanel, setShowDesignPanel] = useState(false);

  // Count visible pages for template
  const visiblePageCount = useMemo(() => {
    return pages.filter(p => p.is_visible !== false).length;
  }, [pages]);

  // ============================================================================
  // Load Data
  // ============================================================================

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setError(null);

      try {
        // Load proposal
        const proposalRes = await fetch(`/api/proposals/${proposalId}`);
        if (!proposalRes.ok) throw new Error('Proposition non trouvée');
        const proposalData = await proposalRes.json();
        setProposal(proposalData.data);

        // Update tab title
        if (activeTabId && proposalData.data?.title) {
          updateTabTitle(activeTabId, `Éditer: ${proposalData.data.title}`);
        }

        // Load pages
        const pagesRes = await fetch(`/api/proposals/${proposalId}/pages`);
        if (!pagesRes.ok) throw new Error('Erreur lors du chargement des pages');
        const pagesData = await pagesRes.json();
        let loadedPages: Page[] = pagesData.data || [];

        // Debug: log loaded pages content
        console.log('[ProposalEditor] Loaded pages:', loadedPages.length);
        loadedPages.forEach((page, i) => {
          console.log(`[ProposalEditor] Page ${i} "${page.title}": content type=${page.content?.type}, nodes=${page.content?.content?.length || 0}`);
        });

        // Transform old structure to new if needed (sections/blocks -> content)
        loadedPages = loadedPages.map((page: Page & { sections?: unknown[] }) => ({
          id: page.id,
          title: page.title,
          sort_order: page.sort_order,
          is_visible: page.is_visible ?? true,
          is_cover: page.is_cover ?? false,
          content: page.content || { type: 'doc', content: [{ type: 'paragraph' }] },
        }));

        // Ensure cover page exists
        if (!loadedPages.some(p => p.is_cover)) {
          // Create cover page if doesn't exist
          const coverRes = await fetch(`/api/proposals/${proposalId}/pages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: 'Couverture',
              is_cover: true,
              sort_order: -1,
              content: {
                type: 'doc',
                content: [
                  { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: proposalData.data?.title || 'Proposition' }] },
                  { type: 'paragraph', content: [{ type: 'text', text: proposalData.data?.client?.nom || '' }] },
                ],
              },
            }),
          });
          if (coverRes.ok) {
            const { data: coverPage } = await coverRes.json();
            loadedPages = [{ ...coverPage, is_cover: true }, ...loadedPages];
          }
        }

        // Sort pages: cover first, then by sort_order
        loadedPages.sort((a, b) => {
          if (a.is_cover) return -1;
          if (b.is_cover) return 1;
          return a.sort_order - b.sort_order;
        });

        setPages(loadedPages);

        // Select first page
        if (loadedPages.length > 0) {
          setSelectedPageId(loadedPages[0].id);
        }

        // Initialize design settings from proposal
        const proposalPresetId = proposalData.data?.preset_id;
        console.log('[ProposalEditor] Loaded proposal preset_id:', proposalPresetId);
        if (proposalPresetId && ['classic', 'modern', 'minimal', 'elegant', 'professional', 'creative'].includes(proposalPresetId)) {
          console.log('[ProposalEditor] Applying preset:', proposalPresetId);
          setDesignSettings(prev => ({
            ...prev,
            presetId: proposalPresetId as ProposalPresetId,
          }));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur inconnue');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [proposalId, activeTabId, updateTabTitle]);

  // ============================================================================
  // Derived State
  // ============================================================================

  const selectedPage = pages.find(p => p.id === selectedPageId);

  // ============================================================================
  // Proposal Title
  // ============================================================================

  const updateProposalTitle = useCallback(async (title: string) => {
    if (!proposal) return;
    setProposal({ ...proposal, title });

    try {
      await fetch(`/api/proposals/${proposalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      if (activeTabId) {
        updateTabTitle(activeTabId, `Éditer: ${title}`);
      }
    } catch (err) {
      console.error('Update proposal title error:', err);
    }
  }, [proposal, proposalId, activeTabId, updateTabTitle]);

  // ============================================================================
  // Page Operations
  // ============================================================================

  const addPage = useCallback(async () => {
    try {
      const newSortOrder = Math.max(...pages.map(p => p.sort_order), 0) + 1;
      const res = await fetch(`/api/proposals/${proposalId}/pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Page ${pages.filter(p => !p.is_cover).length + 1}`,
          sort_order: newSortOrder,
          is_cover: false,
          content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Nouvelle page' }] }, { type: 'paragraph' }] },
        }),
      });
      if (!res.ok) throw new Error('Erreur création page');
      const { data: newPage } = await res.json();

      setPages(prev => [...prev, { ...newPage, is_visible: true, is_cover: false }]);
      setSelectedPageId(newPage.id);
    } catch (err) {
      console.error('Add page error:', err);
    }
  }, [proposalId, pages]);

  const updatePageTitle = useCallback(async (pageId: string, title: string) => {
    setPages(prev => prev.map(p => p.id === pageId ? { ...p, title } : p));

    try {
      await fetch(`/api/proposals/${proposalId}/pages/${pageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
    } catch (err) {
      console.error('Update page title error:', err);
    }
  }, [proposalId]);

  const togglePageVisibility = useCallback(async (pageId: string) => {
    const page = pages.find(p => p.id === pageId);
    if (!page) return;

    const newVisibility = !page.is_visible;
    setPages(prev => prev.map(p => p.id === pageId ? { ...p, is_visible: newVisibility } : p));

    try {
      await fetch(`/api/proposals/${proposalId}/pages/${pageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_visible: newVisibility }),
      });
    } catch (err) {
      console.error('Toggle visibility error:', err);
    }
  }, [proposalId, pages]);

  const deletePage = useCallback(async (pageId: string) => {
    const page = pages.find(p => p.id === pageId);
    if (!page || page.is_cover) return; // Can't delete cover
    if (!(await appConfirm('Supprimer cette page ?'))) return;

    try {
      await fetch(`/api/proposals/${proposalId}/pages/${pageId}`, {
        method: 'DELETE',
      });
      setPages(prev => prev.filter(p => p.id !== pageId));
      if (selectedPageId === pageId) {
        const remaining = pages.filter(p => p.id !== pageId);
        setSelectedPageId(remaining[0]?.id || null);
      }
    } catch (err) {
      console.error('Delete page error:', err);
    }
  }, [proposalId, pages, selectedPageId]);

  const updatePageContent = useCallback(async (pageId: string, content: TipTapContent) => {
    setPages(prev => prev.map(p => p.id === pageId ? { ...p, content } : p));
    setSaveStatus('saving');

    try {
      await fetch(`/api/proposals/${proposalId}/pages/${pageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2000);
    } catch (err) {
      console.error('Update page content error:', err);
      setSaveStatus('error');
    }
  }, [proposalId]);

  const reorderPage = useCallback(async (draggedPageId: string, targetIndex: number) => {
    // Don't allow dropping before cover (index 0)
    if (targetIndex === 0) return;

    const draggedPage = pages.find(p => p.id === draggedPageId);
    if (!draggedPage || draggedPage.is_cover) return;

    // Reorder locally
    const newPages = pages.filter(p => p.id !== draggedPageId);
    newPages.splice(targetIndex, 0, draggedPage);

    // Update sort_order for all non-cover pages
    const updatedPages = newPages.map((p, i) => ({
      ...p,
      sort_order: p.is_cover ? -1 : i,
    }));

    setPages(updatedPages);

    // Save new order to backend
    try {
      // Update each page's sort_order
      for (const page of updatedPages) {
        if (!page.is_cover) {
          await fetch(`/api/proposals/${proposalId}/pages/${page.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sort_order: page.sort_order }),
          });
        }
      }
    } catch (err) {
      console.error('Reorder pages error:', err);
    }
  }, [proposalId, pages]);

  // ============================================================================
  // Render
  // ============================================================================

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">Chargement…</div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-center">
          <p className="mb-2 text-destructive">{error}</p>
          <button onClick={() => window.location.reload()} className="text-sm font-medium text-foreground underline-offset-4 hover:text-primary hover:underline">
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-background">
      {/* ================================================================== */}
      {/* HEADER GLOBAL */}
      {/* ================================================================== */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-6 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className={`h-5 w-1 flex-none rounded-full ${
            STATUS_TONE_BAR[(PROPOSAL_STATUSES[proposal?.status ?? 'DRAFT'] ?? PROPOSAL_STATUSES.DRAFT).tone]
          }`} />
          {/* Editable Title */}
          {editingTitle ? (
            <input
              type="text"
              defaultValue={proposal?.title}
              autoFocus
              className="h-9 rounded-lg border border-border bg-card px-2 text-xl font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              onBlur={(e) => {
                updateProposalTitle(e.target.value);
                setEditingTitle(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  updateProposalTitle(e.currentTarget.value);
                  setEditingTitle(false);
                }
                if (e.key === 'Escape') setEditingTitle(false);
              }}
            />
          ) : (
            <h1
              className="cursor-pointer truncate text-xl font-bold text-foreground hover:text-primary"
              onClick={() => setEditingTitle(true)}
              title="Cliquer pour modifier"
            >
              {proposal?.title}
            </h1>
          )}

          {/* Status Badge */}
          <span className={`inline-flex h-6 items-center rounded-md px-2.5 text-[12px] font-semibold ${
            STATUS_TONE_CLASSES[(PROPOSAL_STATUSES[proposal?.status ?? 'DRAFT'] ?? PROPOSAL_STATUSES.DRAFT).tone]
          }`}>
            {(PROPOSAL_STATUSES[proposal?.status ?? 'DRAFT'] ?? PROPOSAL_STATUSES.DRAFT).label}
          </span>

          {/* Save Status */}
          <span className={`text-sm ${
            saveStatus === 'saving' ? 'text-muted-foreground' :
            saveStatus === 'saved' ? 'text-[#00a35f] dark:text-[#00c875]' :
            saveStatus === 'error' ? 'text-destructive' :
            'text-transparent'
          }`}>
            {saveStatus === 'saving' ? 'Sauvegarde...' :
             saveStatus === 'saved' ? 'Sauvegardé' :
             saveStatus === 'error' ? 'Erreur' : '-'}
          </span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {/* Design button */}
          <button
            onClick={() => setShowDesignPanel(!showDesignPanel)}
            className={`inline-flex h-8 items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors ${
              showDesignPanel
                ? 'border-primary/40 bg-primary/10 text-foreground'
                : 'border-border bg-card text-foreground hover:bg-muted'
            }`}
            title="Options de mise en page"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
            </svg>
            Design
          </button>
          {visiblePageCount > 0 && (
            <button
              onClick={() => setShowSaveAsTemplateModal(true)}
              className="inline-flex h-8 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              title="Enregistrer comme template"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
              </svg>
              Template
            </button>
          )}
          {/* Only show Send button if proposal is linked to a deal */}
          {proposal?.deal && (
            <button
              className={`inline-flex h-8 items-center rounded-md px-3 text-sm font-medium ${
                proposal?.status === 'DRAFT'
                  ? 'cursor-not-allowed bg-muted text-muted-foreground'
                  : 'bg-primary text-primary-foreground hover:bg-primary/90'
              }`}
              disabled={proposal?.status === 'DRAFT'}
            >
              Envoyer
            </button>
          )}
        </div>
      </header>

      {/* ================================================================== */}
      {/* MAIN CONTENT - 3 COLUMNS */}
      {/* ================================================================== */}
      <div className="flex-1 flex overflow-hidden">
        {/* ============================================================== */}
        {/* LEFT SIDEBAR - PAGES */}
        {/* ============================================================== */}
        <aside className="flex w-56 flex-col border-r border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#0067d6]" />
                <span className="text-[15px] font-semibold text-foreground">Pages</span>
                <span className="text-[13px] text-muted-foreground">{pages.length}</span>
              </div>
              <div className="flex items-center gap-1">
                {/* Reorder toggle button */}
                <button
                  onClick={() => setReorderMode(!reorderMode)}
                  className={`rounded p-1 transition-colors ${
                    reorderMode
                      ? 'bg-[#00c875]/15 text-[#00a35f] hover:bg-[#00c875]/25 dark:text-[#00c875]'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                  title={reorderMode ? 'Valider l\'ordre' : 'Réorganiser les pages'}
                >
                  {reorderMode ? (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                    </svg>
                  )}
                </button>
                {/* Add page button */}
                <button
                  onClick={addPage}
                  className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  title="Ajouter une page"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-auto py-2">
            <div className="space-y-0.5">
              {pages.map((page, index) => {
                const isSelected = selectedPageId === page.id;
                const canDrag = reorderMode && !page.is_cover;
                const isDragging = draggedPageId === page.id;
                const isDropTarget = dragOverIndex === index && draggedPageId && draggedPageId !== page.id && !page.is_cover;
                return (
                  <div
                    key={page.id}
                    draggable={canDrag}
                    onDragStart={(e) => {
                      if (!canDrag) {
                        e.preventDefault();
                        return;
                      }
                      setDraggedPageId(page.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', page.id);
                    }}
                    onDragEnd={() => {
                      setDraggedPageId(null);
                      setDragOverIndex(null);
                    }}
                    onDragOver={(e) => {
                      if (!reorderMode || page.is_cover) return;
                      e.preventDefault();
                      if (dragOverIndex !== index) {
                        setDragOverIndex(index);
                      }
                    }}
                    onDragLeave={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const x = e.clientX;
                      const y = e.clientY;
                      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
                        setDragOverIndex(null);
                      }
                    }}
                    onDrop={(e) => {
                      if (!reorderMode) return;
                      e.preventDefault();
                      if (draggedPageId && draggedPageId !== page.id) {
                        reorderPage(draggedPageId, index);
                      }
                      setDraggedPageId(null);
                      setDragOverIndex(null);
                    }}
                    className={`
                      group mx-2 px-3 py-2 rounded-md transition-all duration-150 ease-out relative
                      ${isSelected && !isDragging
                        ? 'border border-primary/30 bg-primary/10'
                        : 'hover:bg-muted/60'
                      }
                      ${!page.is_visible && !isDragging ? 'opacity-50' : ''}
                      ${canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}
                      ${reorderMode && !page.is_cover ? 'border-l-2 border-l-primary/60' : ''}
                      ${isDragging ? 'opacity-40 scale-[0.98] shadow-lg z-10 bg-primary/15' : ''}
                    `}
                    onClick={() => !reorderMode && setSelectedPageId(page.id)}
                  >
                    {/* Drop indicator line */}
                    {isDropTarget && (
                      <div className="absolute -top-1 left-2 right-2 h-1 rounded-full bg-primary shadow-sm" />
                    )}
                    <div className="flex items-center gap-2">
                      {/* Drag handle in reorder mode, or cover icon/page number */}
                      {reorderMode && !page.is_cover ? (
                        <svg className="h-4 w-4 flex-shrink-0 text-muted-foreground" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M7 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 2zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 14zm6-8a2 2 0 1 0-.001-4.001A2 2 0 0 0 13 6zm0 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 14z"/>
                        </svg>
                      ) : page.is_cover ? (
                        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#8e4bd0] text-[11px] font-bold text-white">
                          C
                        </span>
                      ) : (
                        <span className={`flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-semibold ${
                          isSelected ? 'bg-[#0067d6] text-white' : 'bg-muted text-muted-foreground'
                        }`}>
                          {pages.filter(p => !p.is_cover).findIndex(p => p.id === page.id) + 1}
                        </span>
                      )}

                      {/* Page title or edit input */}
                      {editingPageId === page.id ? (
                        <input
                          type="text"
                          defaultValue={page.title}
                          autoFocus
                          className="min-w-0 flex-1 rounded border border-border bg-card px-2 py-0.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => {
                            updatePageTitle(page.id, e.target.value);
                            setEditingPageId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              updatePageTitle(page.id, e.currentTarget.value);
                              setEditingPageId(null);
                            }
                            if (e.key === 'Escape') setEditingPageId(null);
                          }}
                        />
                      ) : (
                        <span className={`flex-1 text-sm truncate ${
                          isSelected ? 'font-medium text-foreground' : 'text-foreground/80'
                        }`}>{page.title}</span>
                      )}

                      {/* Visibility indicator (always show if hidden) */}
                      {!page.is_visible && (
                        <svg className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      )}

                      {/* Actions - show on hover only (hidden in reorder mode) */}
                      {!reorderMode && (
                      <div className={`flex items-center gap-0.5 transition-opacity ${
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}>
                        {/* Visibility toggle */}
                        <button
                          onClick={(e) => { e.stopPropagation(); togglePageVisibility(page.id); }}
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          title={page.is_visible ? 'Masquer' : 'Afficher'}
                        >
                          {page.is_visible ? (
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                            </svg>
                          )}
                        </button>

                        {/* Rename */}
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditingPageId(page.id); }}
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          title="Renommer"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                          </svg>
                        </button>

                        {/* Delete (not for cover) */}
                        {!page.is_cover && (
                          <button
                            onClick={(e) => { e.stopPropagation(); deletePage(page.id); }}
                            className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            title="Supprimer"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        )}
                      </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Zone de drop pour dernière position */}
              {reorderMode && draggedPageId && (
                <div
                  className={`mx-2 h-10 rounded-md transition-all duration-150 flex items-center justify-center ${
                    dragOverIndex === pages.length
                      ? 'border-2 border-dashed border-primary/60 bg-primary/10'
                      : 'border-2 border-dashed border-transparent hover:border-border'
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverIndex(pages.length);
                  }}
                  onDragLeave={() => setDragOverIndex(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedPageId) {
                      reorderPage(draggedPageId, pages.length);
                    }
                    setDraggedPageId(null);
                    setDragOverIndex(null);
                  }}
                >
                  {dragOverIndex === pages.length && (
                    <span className="text-xs font-medium text-primary">Déposer ici</span>
                  )}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* ============================================================== */}
        {/* CENTER - DOCUMENT (TipTap Editor) - A4 Format */}
        {/* ============================================================== */}
        <main className="flex flex-1 flex-col overflow-hidden bg-muted">
          {selectedPage ? (
            <PageEditor
              key={selectedPage.id}
              page={selectedPage}
              proposalTitle={proposal?.title || ''}
              clientName={proposal?.client?.nom || ''}
              onContentChange={(content) => updatePageContent(selectedPage.id, content)}
              designSettings={designSettings}
            />
          ) : (
            <div className="flex-1 overflow-auto py-8">
              <div className="flex justify-center">
                <div className="flex min-h-[1123px] w-[794px] items-center justify-center rounded-lg border border-border bg-card shadow-sm">
                  <p className="text-muted-foreground">Sélectionnez une page pour commencer</p>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* ============================================================== */}
        {/* RIGHT SIDEBAR - DESIGN SETTINGS */}
        {/* ============================================================== */}
        {showDesignPanel && (
          <aside className="flex w-72 flex-col overflow-hidden border-l border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#8e4bd0]" />
                <span className="text-[15px] font-semibold text-foreground">Design</span>
              </div>
              <button
                onClick={() => setShowDesignPanel(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 space-y-6">
              {/* Preset Selector */}
              <div>
                <label className="mb-2 block text-xs font-medium text-muted-foreground">
                  Modèle de mise en page
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {PROPOSAL_PRESETS.map((preset) => {
                    const isSelected = designSettings.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        onClick={() => setDesignSettings(s => ({ ...s, presetId: preset.id }))}
                        className={`
                          flex flex-col items-center p-2 rounded-lg border transition-all text-left
                          ${isSelected
                            ? 'border-primary bg-primary/10 ring-1 ring-primary'
                            : 'border-border hover:bg-muted/60'
                          }
                        `}
                        title={preset.description}
                      >
                        <div className={`w-full aspect-[5/7] rounded mb-1.5 flex items-center justify-center ${isSelected ? 'text-primary' : 'text-muted-foreground'}`}>
                          <PresetThumbnail presetId={preset.id} />
                        </div>
                        <span className={`text-[11px] font-medium ${isSelected ? 'text-foreground' : 'text-muted-foreground'}`}>
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Color & Font */}
              <div>
                <label className="mb-2 block text-xs font-medium text-muted-foreground">
                  Couleurs et police
                </label>
                <div className="space-y-3">
                  {/* Primary Color */}
                  <div className="flex items-center gap-3">
                    <label className="w-20 text-sm text-foreground">Primaire</label>
                    <input
                      type="color"
                      value={designSettings.primaryColor}
                      onChange={(e) => setDesignSettings(s => ({ ...s, primaryColor: e.target.value }))}
                      className="h-8 w-8 cursor-pointer rounded border border-border bg-card"
                    />
                    <input
                      type="text"
                      value={designSettings.primaryColor}
                      onChange={(e) => setDesignSettings(s => ({ ...s, primaryColor: e.target.value }))}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-card px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  {/* Accent Color */}
                  <div className="flex items-center gap-3">
                    <label className="w-20 text-sm text-foreground">Accent</label>
                    <input
                      type="color"
                      value={designSettings.accentColor}
                      onChange={(e) => setDesignSettings(s => ({ ...s, accentColor: e.target.value }))}
                      className="h-8 w-8 cursor-pointer rounded border border-border bg-card"
                    />
                    <input
                      type="text"
                      value={designSettings.accentColor}
                      onChange={(e) => setDesignSettings(s => ({ ...s, accentColor: e.target.value }))}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-card px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  {/* Font */}
                  <div className="flex items-center gap-3">
                    <label className="w-20 text-sm text-foreground">Police</label>
                    <select
                      value={designSettings.fontFamily}
                      onChange={(e) => setDesignSettings(s => ({ ...s, fontFamily: e.target.value as 'sans' | 'serif' | 'mono' }))}
                      className="h-8 flex-1 rounded-lg border border-border bg-card px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    >
                      <option value="sans">Sans-serif</option>
                      <option value="serif">Serif</option>
                      <option value="mono">Mono</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Visual Options */}
              <div>
                <label className="mb-2 block text-xs font-medium text-muted-foreground">
                  Options visuelles
                </label>
                <div className="space-y-2">
                  <ToggleOption
                    checked={designSettings.visualOptions.showLogo}
                    onChange={() => setDesignSettings(s => ({
                      ...s,
                      visualOptions: { ...s.visualOptions, showLogo: !s.visualOptions.showLogo }
                    }))}
                    label="Afficher le logo"
                  />
                  <ToggleOption
                    checked={designSettings.visualOptions.showSectionNumbers}
                    onChange={() => setDesignSettings(s => ({
                      ...s,
                      visualOptions: { ...s.visualOptions, showSectionNumbers: !s.visualOptions.showSectionNumbers }
                    }))}
                    label="Sections numérotées"
                  />
                  <ToggleOption
                    checked={designSettings.visualOptions.showTableOfContents}
                    onChange={() => setDesignSettings(s => ({
                      ...s,
                      visualOptions: { ...s.visualOptions, showTableOfContents: !s.visualOptions.showTableOfContents }
                    }))}
                    label="Table des matières"
                  />
                  <ToggleOption
                    checked={designSettings.visualOptions.showPageNumbers}
                    onChange={() => setDesignSettings(s => ({
                      ...s,
                      visualOptions: { ...s.visualOptions, showPageNumbers: !s.visualOptions.showPageNumbers }
                    }))}
                    label="Numéros de page"
                  />
                </div>
              </div>

              {/* Footer Text */}
              <div>
                <label className="mb-2 block text-xs font-medium text-muted-foreground">
                  Pied de page
                </label>
                <input
                  type="text"
                  value={designSettings.visualOptions.footerText || ''}
                  onChange={(e) => setDesignSettings(s => ({
                    ...s,
                    visualOptions: { ...s.visualOptions, footerText: e.target.value }
                  }))}
                  placeholder="Texte personnalisé..."
                  className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>
          </aside>
        )}

      </div>

      {/* Save As Template Modal */}
      {showSaveAsTemplateModal && proposal && (
        <SaveAsTemplateModal
          proposalId={proposalId}
          proposalTitle={proposal.title}
          pageCount={visiblePageCount}
          onClose={() => setShowSaveAsTemplateModal(false)}
          onCreated={(templateName) => {
            toast.success(`Template "${templateName}" cree avec succes`);
            setShowSaveAsTemplateModal(false);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// Save As Template Modal
// ============================================================================

interface SaveAsTemplateModalProps {
  proposalId: string;
  proposalTitle: string;
  pageCount: number;
  onClose: () => void;
  onCreated: (templateName: string) => void;
}

function SaveAsTemplateModal({
  proposalId,
  proposalTitle,
  pageCount,
  onClose,
  onCreated,
}: SaveAsTemplateModalProps) {
  const [name, setName] = useState(`${proposalTitle} - Template`);
  const [description, setDescription] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!name.trim()) {
      setError('Le nom du template est requis');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const res = await fetch('/api/proposals/templates/from-proposal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposalId,
          name: name.trim(),
          description: description.trim() || undefined,
          isDefault,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Erreur lors de la creation');
        return;
      }

      onCreated(data.data.name);
    } catch (err) {
      console.error('Error creating template:', err);
      setError('Erreur de connexion');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="mx-4 w-full max-w-md rounded-xl border border-border bg-card shadow-xl">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#8e4bd0]" />
          <h2 className="text-[15px] font-semibold text-foreground">
            Enregistrer comme template
          </h2>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit}>
          <div className="space-y-4 p-5">
            {error && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="template-name"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Nom du template *
              </label>
              <input
                id="template-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mon template"
                disabled={saving}
                className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-muted disabled:text-muted-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="template-description"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Description (optionnel)
              </label>
              <textarea
                id="template-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Description du template..."
                disabled={saving}
                rows={3}
                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-muted disabled:text-muted-foreground"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                disabled={saving}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <span className="text-sm text-foreground">Definir comme template par defaut</span>
            </label>

            <p className="text-sm text-muted-foreground">
              Ce template contiendra {pageCount} page{pageCount > 1 ? 's' : ''}.
            </p>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-2 border-t border-border px-5 py-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="inline-flex h-9 items-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {saving && (
                <span className="h-4 w-4 animate-spin rounded-full border-b-2 border-current" />
              )}
              {saving ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// Page Editor Component
// ============================================================================

interface PageEditorProps {
  page: Page;
  proposalTitle: string;
  clientName: string;
  onContentChange: (content: TipTapContent) => void;
  designSettings: ProposalDesignSettings;
}

function PageEditor({ page, proposalTitle, clientName, onContentChange, designSettings }: PageEditorProps) {
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Debounced save
  const handleUpdate = useCallback((json: TipTapContent) => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      onContentChange(json);
    }, 700);
  }, [onContentChange]);

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  // Get content based on page type
  const content = page.is_cover && !page.content?.content?.length
    ? {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 1, textAlign: 'center' }, content: [{ type: 'text', text: proposalTitle }] },
          { type: 'paragraph', attrs: { textAlign: 'center' } },
          { type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ type: 'text', text: clientName }] },
        ],
      }
    : page.content;

  // Create a key to force re-render when page or design changes
  const editorKey = `${page.id}-${designSettings.presetId}-${designSettings.primaryColor}-${designSettings.accentColor}-${designSettings.fontFamily}`;

  return (
    <TipTapPageEditor
      key={editorKey}
      content={content}
      onChange={handleUpdate}
      placeholder={page.is_cover ? "Titre de la proposition..." : "Commencez à rédiger cette page..."}
      coverMode={page.is_cover}
      designSettings={designSettings}
    />
  );
}

// ============================================================================
// TipTap Page Editor
// ============================================================================

interface TipTapPageEditorProps {
  content: TipTapContent;
  onChange: (json: TipTapContent) => void;
  placeholder?: string;
  coverMode?: boolean;
  designSettings: ProposalDesignSettings;
}

function TipTapPageEditor({ content, onChange, placeholder = 'Commencez a ecrire...', coverMode = false, designSettings }: TipTapPageEditorProps) {
  const [styleDropdownOpen, setStyleDropdownOpen] = useState(false);
  const [insertDropdownOpen, setInsertDropdownOpen] = useState(false);

  // Get font family CSS
  const getFontFamily = () => {
    switch (designSettings.fontFamily) {
      case 'serif': return "'Georgia', 'Times New Roman', serif";
      case 'mono': return "'Menlo', 'Monaco', 'Courier New', monospace";
      default: return "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    }
  };

  // Get preset-specific styles
  const getPresetStyles = () => {
    const { presetId, primaryColor, accentColor } = designSettings;

    switch (presetId) {
      case 'modern':
        return {
          h1Style: `
            font-size: 2.5rem;
            font-weight: 800;
            letter-spacing: -0.025em;
            margin-bottom: 1.5rem;
            padding-bottom: 1rem;
            border-bottom: 3px solid ${accentColor};
          `,
          h2Style: `
            font-size: 1.75rem;
            font-weight: 700;
            margin-top: 2rem;
            margin-bottom: 1rem;
            padding-left: 1rem;
            border-left: 4px solid ${accentColor};
          `,
          blockStyle: `
            background: linear-gradient(135deg, ${accentColor}08 0%, transparent 100%);
            border-radius: 12px;
            padding: 1.5rem;
          `,
          containerClass: 'preset-modern',
        };

      case 'minimal':
        return {
          h1Style: `
            font-size: 2rem;
            font-weight: 300;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            margin-bottom: 2rem;
          `,
          h2Style: `
            font-size: 1.25rem;
            font-weight: 400;
            letter-spacing: 0.1em;
            text-transform: uppercase;
            margin-top: 2.5rem;
            margin-bottom: 1rem;
            color: ${primaryColor}99;
          `,
          blockStyle: `
            background: transparent;
            border: 1px solid #e5e7eb;
          `,
          containerClass: 'preset-minimal',
        };

      case 'elegant':
        return {
          h1Style: `
            font-size: 2.25rem;
            font-weight: 600;
            text-align: center;
            margin-bottom: 1rem;
            padding-bottom: 1rem;
            border-bottom: 1px solid ${primaryColor}30;
          `,
          h2Style: `
            font-size: 1.5rem;
            font-weight: 500;
            margin-top: 2rem;
            margin-bottom: 1rem;
            text-align: center;
            position: relative;
          `,
          blockStyle: `
            background: #fafafa;
            border: 1px solid #e5e7eb;
            border-radius: 2px;
          `,
          containerClass: 'preset-elegant',
        };

      case 'professional':
        return {
          h1Style: `
            font-size: 1.875rem;
            font-weight: 700;
            margin-bottom: 0.5rem;
            padding: 0.75rem 1rem;
            background: ${primaryColor};
            color: white !important;
            border-radius: 4px;
          `,
          h2Style: `
            font-size: 1.25rem;
            font-weight: 600;
            margin-top: 1.5rem;
            margin-bottom: 0.75rem;
            padding: 0.5rem 0;
            border-bottom: 2px solid ${primaryColor};
          `,
          blockStyle: `
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
          `,
          containerClass: 'preset-professional',
        };

      case 'creative':
        return {
          h1Style: `
            font-size: 2.75rem;
            font-weight: 900;
            margin-bottom: 1rem;
            background: linear-gradient(135deg, ${primaryColor} 0%, ${accentColor} 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            background-clip: text;
          `,
          h2Style: `
            font-size: 1.5rem;
            font-weight: 700;
            margin-top: 2rem;
            margin-bottom: 1rem;
            position: relative;
            padding-left: 1.5rem;
          `,
          blockStyle: `
            background: linear-gradient(135deg, ${accentColor}15 0%, ${primaryColor}10 100%);
            border-radius: 16px;
            border: none;
          `,
          containerClass: 'preset-creative',
        };

      default: // classic
        return {
          h1Style: `
            font-size: 2rem;
            font-weight: 700;
            margin-bottom: 1rem;
          `,
          h2Style: `
            font-size: 1.5rem;
            font-weight: 600;
            margin-top: 1.5rem;
            margin-bottom: 0.75rem;
          `,
          blockStyle: `
            background: #f9fafb;
            border: 1px dashed #e5e7eb;
            border-radius: 8px;
          `,
          containerClass: 'preset-classic',
        };
    }
  };

  const presetStyles = getPresetStyles();

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder,
      }),
      Image.configure({
        HTMLAttributes: {
          class: 'max-w-full h-auto rounded-lg',
        },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-blue-600 underline hover:text-blue-800',
        },
      }),
      Youtube.configure({
        width: 640,
        height: 360,
        HTMLAttributes: {
          class: 'rounded-lg overflow-hidden my-4',
        },
      }),
      Table.configure({
        resizable: true,
        HTMLAttributes: {
          class: 'border-collapse table-auto w-full',
        },
      }),
      TableRow,
      TableCell,
      TableHeader,
      TwoColumns,
      ColumnBlock,
    ],
    content,
    immediatelyRender: false,
    onUpdate: ({ editor }) => {
      onChange(editor.getJSON() as TipTapContent);
    },
    editorProps: {
      attributes: {
        class: 'prose prose-lg max-w-none focus:outline-none min-h-full px-16 py-[72px]',
      },
    },
  });

  // Get current style label
  const getCurrentStyleLabel = () => {
    if (!editor) return 'Style';
    if (editor.isActive('heading', { level: 1 })) return 'Titre 1';
    if (editor.isActive('heading', { level: 2 })) return 'Titre 2';
    if (editor.isActive('heading', { level: 3 })) return 'Titre 3';
    return 'Paragraphe';
  };

  if (!editor) {
    return (
      <div className="flex flex-col flex-1 h-full overflow-hidden">
        <div className="flex flex-shrink-0 items-center gap-1 border-b border-border bg-card px-4 py-2">
          <div className="h-8 w-24 animate-pulse rounded bg-muted" />
        </div>
        <div className="flex-1 overflow-auto py-8">
          <div className="flex justify-center">
            <div className="w-[794px] min-h-[1123px] bg-white border border-gray-200 shadow-sm rounded-lg overflow-hidden">
              <div className="px-16 py-[72px] animate-pulse">
                <div className="h-8 bg-gray-100 rounded w-1/3 mb-4" />
                <div className="h-4 bg-gray-100 rounded w-full mb-2" />
                <div className="h-4 bg-gray-100 rounded w-2/3" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 h-full overflow-hidden">
      {/* Toolbar - fixed at top */}
      <div className="flex flex-shrink-0 flex-wrap items-center gap-1 border-b border-border bg-card px-4 py-2">
        {/* Style Dropdown */}
        <div className="relative">
          <button
            onClick={() => setStyleDropdownOpen(!styleDropdownOpen)}
            className="flex h-8 min-w-[100px] items-center gap-1 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-muted"
          >
            <span>{getCurrentStyleLabel()}</span>
            <svg className="w-4 h-4 ml-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {styleDropdownOpen && (
            <div className="absolute left-0 top-full z-20 mt-1 w-40 rounded-lg border border-border bg-card py-1 shadow-lg">
              <button
                onClick={() => { editor.chain().focus().setParagraph().run(); setStyleDropdownOpen(false); }}
                className={`w-full text-left px-3 py-1.5 text-sm hover:bg-muted ${!editor.isActive('heading') ? 'bg-primary/10 text-foreground' : 'text-foreground/80'}`}
              >
                Paragraphe
              </button>
              <button
                onClick={() => { editor.chain().focus().toggleHeading({ level: 1 }).run(); setStyleDropdownOpen(false); }}
                className={`w-full text-left px-3 py-1.5 text-lg font-bold hover:bg-muted ${editor.isActive('heading', { level: 1 }) ? 'bg-primary/10 text-foreground' : 'text-foreground/80'}`}
              >
                Titre 1
              </button>
              <button
                onClick={() => { editor.chain().focus().toggleHeading({ level: 2 }).run(); setStyleDropdownOpen(false); }}
                className={`w-full text-left px-3 py-1.5 text-base font-semibold hover:bg-muted ${editor.isActive('heading', { level: 2 }) ? 'bg-primary/10 text-foreground' : 'text-foreground/80'}`}
              >
                Titre 2
              </button>
              <button
                onClick={() => { editor.chain().focus().toggleHeading({ level: 3 }).run(); setStyleDropdownOpen(false); }}
                className={`w-full text-left px-3 py-1.5 text-sm font-semibold hover:bg-muted ${editor.isActive('heading', { level: 3 }) ? 'bg-primary/10 text-foreground' : 'text-foreground/80'}`}
              >
                Titre 3
              </button>
            </div>
          )}
        </div>

        <div className="mx-1 h-5 w-px bg-border" />

        {/* Text formatting */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={editor.isActive('bold')}
          title="Gras (Ctrl+B)"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" stroke="currentColor" strokeWidth="2" fill="none"/>
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={editor.isActive('italic')}
          title="Italique (Ctrl+I)"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="19" y1="4" x2="10" y2="4" />
            <line x1="14" y1="20" x2="5" y2="20" />
            <line x1="15" y1="4" x2="9" y2="20" />
          </svg>
        </ToolbarButton>

        <div className="mx-1 h-5 w-px bg-border" />

        {/* Lists */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={editor.isActive('bulletList')}
          title="Liste à puces"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="9" y1="6" x2="20" y2="6" />
            <line x1="9" y1="12" x2="20" y2="12" />
            <line x1="9" y1="18" x2="20" y2="18" />
            <circle cx="5" cy="6" r="1" fill="currentColor" />
            <circle cx="5" cy="12" r="1" fill="currentColor" />
            <circle cx="5" cy="18" r="1" fill="currentColor" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={editor.isActive('orderedList')}
          title="Liste numérotée"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="10" y1="6" x2="20" y2="6" />
            <line x1="10" y1="12" x2="20" y2="12" />
            <line x1="10" y1="18" x2="20" y2="18" />
            <text x="4" y="7" fontSize="6" fill="currentColor" stroke="none">1</text>
            <text x="4" y="13" fontSize="6" fill="currentColor" stroke="none">2</text>
            <text x="4" y="19" fontSize="6" fill="currentColor" stroke="none">3</text>
          </svg>
        </ToolbarButton>

        <div className="mx-1 h-5 w-px bg-border" />

        {/* Alignment */}
        <ToolbarButton
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
          active={editor.isActive({ textAlign: 'left' })}
          title="Aligner à gauche"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="4" y1="6" x2="20" y2="6" />
            <line x1="4" y1="12" x2="14" y2="12" />
            <line x1="4" y1="18" x2="18" y2="18" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          active={editor.isActive({ textAlign: 'center' })}
          title="Centrer"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="4" y1="6" x2="20" y2="6" />
            <line x1="7" y1="12" x2="17" y2="12" />
            <line x1="5" y1="18" x2="19" y2="18" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
          active={editor.isActive({ textAlign: 'right' })}
          title="Aligner à droite"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="4" y1="6" x2="20" y2="6" />
            <line x1="10" y1="12" x2="20" y2="12" />
            <line x1="6" y1="18" x2="20" y2="18" />
          </svg>
        </ToolbarButton>

        <div className="mx-1 h-5 w-px bg-border" />

        {/* Other tools */}
        <ToolbarButton
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          title="Séparateur"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="4" y1="12" x2="20" y2="12" />
          </svg>
        </ToolbarButton>

        <ToolbarButton
          onClick={() => {
            const url = window.prompt('URL de l\'image:');
            if (url) {
              editor.chain().focus().setImage({ src: url }).run();
            }
          }}
          title="Image"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </ToolbarButton>

        {/* Link button */}
        <ToolbarButton
          onClick={() => {
            const previousUrl = editor.getAttributes('link').href;
            const url = window.prompt('URL du lien:', previousUrl);
            if (url === null) return;
            if (url === '') {
              editor.chain().focus().extendMarkRange('link').unsetLink().run();
              return;
            }
            editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
          }}
          active={editor.isActive('link')}
          title="Lien"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
        </ToolbarButton>

        {/* Video embed button */}
        <ToolbarButton
          onClick={() => {
            const url = window.prompt('URL de la video (YouTube, Vimeo):');
            if (url) {
              editor.chain().focus().setYoutubeVideo({ src: url }).run();
            }
          }}
          title="Video"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </ToolbarButton>

        <div className="mx-1 h-5 w-px bg-border" />

        {/* Insert dropdown for columns */}
        <div className="relative">
          <button
            onClick={() => setInsertDropdownOpen(!insertDropdownOpen)}
            className="flex h-8 items-center gap-1 rounded px-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Inserer un bloc"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
            </svg>
            <span>Bloc</span>
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {insertDropdownOpen && (
            <div className="absolute left-0 top-full z-20 mt-1 w-56 rounded-lg border border-border bg-card py-1 shadow-lg">
              <button
                onClick={() => {
                  editor.chain().focus().insertContent({
                    type: 'twoColumns',
                    content: [
                      { type: 'columnBlock', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Colonne 1' }] }] },
                      { type: 'columnBlock', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Colonne 2' }] }] },
                    ],
                  }).run();
                  setInsertDropdownOpen(false);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
                </svg>
                <div>
                  <div className="font-medium text-foreground">2 colonnes texte</div>
                  <div className="text-xs text-muted-foreground">Texte | Texte</div>
                </div>
              </button>
              <button
                onClick={() => {
                  editor.chain().focus().insertContent({
                    type: 'twoColumns',
                    content: [
                      { type: 'columnBlock', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Votre texte ici...' }] }] },
                      { type: 'columnBlock', content: [{ type: 'image', attrs: { src: 'https://placehold.co/400x300?text=Image' } }] },
                    ],
                  }).run();
                  setInsertDropdownOpen(false);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <div>
                  <div className="font-medium text-foreground">Texte + Image</div>
                  <div className="text-xs text-muted-foreground">Texte | Image</div>
                </div>
              </button>
              <button
                onClick={() => {
                  editor.chain().focus().insertContent({
                    type: 'twoColumns',
                    content: [
                      { type: 'columnBlock', content: [{ type: 'image', attrs: { src: 'https://placehold.co/400x300?text=Image' } }] },
                      { type: 'columnBlock', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Votre texte ici...' }] }] },
                    ],
                  }).run();
                  setInsertDropdownOpen(false);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <div>
                  <div className="font-medium text-foreground">Image + Texte</div>
                  <div className="text-xs text-muted-foreground">Image | Texte</div>
                </div>
              </button>
              <button
                onClick={() => {
                  editor.chain().focus().insertContent({
                    type: 'twoColumns',
                    content: [
                      { type: 'columnBlock', content: [{ type: 'image', attrs: { src: 'https://placehold.co/400x300?text=Image+1' } }] },
                      { type: 'columnBlock', content: [{ type: 'image', attrs: { src: 'https://placehold.co/400x300?text=Image+2' } }] },
                    ],
                  }).run();
                  setInsertDropdownOpen(false);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <div>
                  <div className="font-medium text-foreground">2 Images</div>
                  <div className="text-xs text-muted-foreground">Image | Image</div>
                </div>
              </button>

              {/* Separator */}
              <div className="my-1 border-t border-border" />

              {/* Callout */}
              <button
                onClick={() => {
                  editor.chain().focus().insertContent({
                    type: 'blockquote',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Votre note ou conseil ici...' }] }],
                  }).run();
                  setInsertDropdownOpen(false);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <div>
                  <div className="font-medium text-foreground">Callout</div>
                  <div className="text-xs text-muted-foreground">Note ou conseil mis en avant</div>
                </div>
              </button>

              {/* Table */}
              <button
                onClick={() => {
                  editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
                  setInsertDropdownOpen(false);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
                <div>
                  <div className="font-medium text-foreground">Tableau</div>
                  <div className="text-xs text-muted-foreground">3x3 avec en-tete</div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Table BubbleMenu - appears near the table when cursor is inside */}
      <BubbleMenu
        editor={editor}
        shouldShow={({ editor }) => editor.isActive('table')}
        options={{
          placement: 'top',
          offset: { mainAxis: 8, crossAxis: 0 },
        }}
      >
        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-lg">
          {/* Column controls */}
          <div className="flex items-center">
            <button
              onClick={() => editor.chain().focus().addColumnBefore().run()}
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Ajouter colonne avant"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19V5m-7 7h14" />
              </svg>
            </button>
            <button
              onClick={() => editor.chain().focus().addColumnAfter().run()}
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Ajouter colonne apres"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m7-7H5" />
              </svg>
            </button>
            <button
              onClick={() => editor.chain().focus().deleteColumn().run()}
              className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              title="Supprimer colonne"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 3v18M15 3v18M3 9h18M3 15h18" />
              </svg>
            </button>
          </div>
          <div className="h-5 w-px bg-border" />
          {/* Row controls */}
          <div className="flex items-center">
            <button
              onClick={() => editor.chain().focus().addRowBefore().run()}
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Ajouter ligne avant"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 11h14M12 5v14" />
              </svg>
            </button>
            <button
              onClick={() => editor.chain().focus().addRowAfter().run()}
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Ajouter ligne apres"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 12H5m7 7V5" />
              </svg>
            </button>
            <button
              onClick={() => editor.chain().focus().deleteRow().run()}
              className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              title="Supprimer ligne"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9h18M3 15h18M9 3v18M15 3v18" />
              </svg>
            </button>
          </div>
          <div className="h-5 w-px bg-border" />
          {/* Delete table */}
          <button
            onClick={() => editor.chain().focus().deleteTable().run()}
            className="rounded p-1.5 text-destructive hover:bg-destructive/10"
            title="Supprimer le tableau"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </BubbleMenu>

      {/* Scrollable A4 content area */}
      <div className="flex-1 overflow-auto py-8">
        <div className="flex justify-center">
          <div
            className={`w-[794px] min-h-[1123px] bg-white shadow-lg overflow-hidden ${presetStyles.containerClass} ${coverMode ? 'cover-editor' : ''}`}
            style={{
              fontFamily: getFontFamily(),
              borderRadius: designSettings.presetId === 'creative' ? '16px' : designSettings.presetId === 'modern' ? '12px' : '8px',
              border: '1px solid #e5e7eb',
            }}
          >
            {/* Preset-specific top decoration */}
            {designSettings.presetId === 'creative' && (
              <div
                className="h-2"
                style={{ background: `linear-gradient(90deg, ${designSettings.primaryColor} 0%, ${designSettings.accentColor} 100%)` }}
              />
            )}
            {designSettings.presetId === 'modern' && (
              <div className="h-1" style={{ background: designSettings.accentColor }} />
            )}
            {designSettings.presetId === 'professional' && (
              <div className="h-1" style={{ background: designSettings.primaryColor }} />
            )}
            {designSettings.presetId === 'elegant' && (
              <div className="flex justify-center py-2">
                <div className="w-24 h-px" style={{ background: designSettings.primaryColor }} />
              </div>
            )}
            {(designSettings.presetId === 'classic' || designSettings.presetId === 'minimal') && (
              <div className="h-1" style={{ background: designSettings.accentColor }} />
            )}

            <EditorContent editor={editor} className="h-full p-12" />
          </div>
        </div>
      </div>

      {/* Dynamic Styles based on designSettings and preset */}
      <style jsx global>{`
        .ProseMirror {
          outline: none;
          min-height: 100%;
          color: #111827;
          font-family: ${getFontFamily()};
        }
        .ProseMirror p.is-editor-empty:first-child::before {
          color: #9ca3af;
          content: attr(data-placeholder);
          float: left;
          height: 0;
          pointer-events: none;
        }

        /* H1 Styles - Preset specific */
        .ProseMirror h1 {
          line-height: 1.2;
          color: ${designSettings.primaryColor};
          ${presetStyles.h1Style}
        }
        .cover-editor .ProseMirror h1 {
          text-align: center;
          margin-top: 200px;
        }

        /* H2 Styles - Preset specific */
        .ProseMirror h2 {
          line-height: 1.3;
          color: ${designSettings.primaryColor};
          ${presetStyles.h2Style}
        }

        /* H3 Styles */
        .ProseMirror h3 {
          font-size: 1.25rem;
          font-weight: 600;
          margin-bottom: 0.5rem;
          line-height: 1.4;
          color: ${designSettings.primaryColor};
        }
        .ProseMirror p {
          margin-bottom: 0.75rem;
          line-height: 1.6;
          color: #374151;
        }
        .cover-editor .ProseMirror p {
          text-align: center;
          color: #4b5563;
        }

        /* Creative preset - decorative elements */
        .preset-creative .ProseMirror h2::before {
          content: '';
          position: absolute;
          left: 0;
          top: 50%;
          transform: translateY(-50%);
          width: 8px;
          height: 8px;
          background: ${designSettings.accentColor};
          border-radius: 50%;
        }

        /* Elegant preset - decorative separators */
        .preset-elegant .ProseMirror h2::after {
          content: '';
          display: block;
          width: 40px;
          height: 1px;
          background: ${designSettings.primaryColor}50;
          margin: 0.5rem auto 0;
        }

        /* Professional preset - section numbering feel */
        .preset-professional .ProseMirror h2 {
          background: ${designSettings.primaryColor}08;
          padding: 0.5rem 1rem;
          margin-left: -1rem;
          margin-right: -1rem;
        }

        /* Modern preset - card-like sections */
        .preset-modern .ProseMirror > * + h2 {
          margin-top: 2.5rem;
        }

        .ProseMirror ul, .ProseMirror ol {
          padding-left: 1.5rem;
          margin-bottom: 0.75rem;
        }
        .ProseMirror li {
          margin-bottom: 0.25rem;
        }
        .ProseMirror hr {
          border: none;
          border-top: 2px solid ${designSettings.accentColor};
          margin: 1.5rem 0;
        }
        .ProseMirror img {
          max-width: 100%;
          height: auto;
          border-radius: 0.5rem;
          margin: 1rem 0;
        }
        .ProseMirror blockquote {
          border-left: 3px solid ${designSettings.accentColor};
          padding-left: 1rem;
          color: #4b5563;
          margin: 1rem 0;
          font-style: italic;
        }
        /* Links */
        .ProseMirror a {
          color: ${designSettings.accentColor};
          text-decoration: underline;
        }
        .ProseMirror a:hover {
          opacity: 0.8;
        }
        /* YouTube embeds */
        .ProseMirror iframe {
          border-radius: 0.5rem;
          margin: 1rem 0;
          max-width: 100%;
        }
        /* Two columns layout - Preset specific */
        .ProseMirror .two-columns-block {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 24px;
          margin: 1.5rem 0;
          padding: 1rem;
          ${presetStyles.blockStyle}
        }
        .ProseMirror .column-block {
          min-height: 80px;
          padding: 0.5rem;
        }
        .ProseMirror .column-block:focus-within {
          outline: 2px solid ${designSettings.accentColor};
          outline-offset: 2px;
          border-radius: 4px;
        }

        /* Preset-specific block styles */
        .preset-creative .ProseMirror .two-columns-block {
          border-radius: 16px;
        }
        .preset-modern .ProseMirror .two-columns-block {
          border-radius: 12px;
          box-shadow: 0 1px 3px rgba(0,0,0,0.05);
        }
        .preset-minimal .ProseMirror .two-columns-block {
          border-radius: 0;
          background: transparent;
          border: 1px solid #e5e7eb;
        }
        .preset-elegant .ProseMirror .two-columns-block {
          border-radius: 2px;
        }
        .preset-professional .ProseMirror .two-columns-block {
          border-radius: 4px;
        }
        /* Text alignment */
        .ProseMirror [style*="text-align: center"],
        .ProseMirror [data-text-align="center"] {
          text-align: center;
        }
        .ProseMirror [style*="text-align: right"],
        .ProseMirror [data-text-align="right"] {
          text-align: right;
        }

        /* Table styles */
        .ProseMirror table {
          border-collapse: collapse;
          width: 100%;
          margin: 1rem 0;
          font-size: 0.9rem;
        }
        .ProseMirror th,
        .ProseMirror td {
          border: 1px solid #d1d5db;
          padding: 0.5rem 0.75rem;
          text-align: left;
          vertical-align: top;
        }
        .ProseMirror th {
          background-color: ${designSettings.primaryColor}10;
          font-weight: 600;
          color: ${designSettings.primaryColor};
        }
        .ProseMirror tr:hover td {
          background-color: #f9fafb;
        }
        .ProseMirror .selectedCell {
          background-color: ${designSettings.accentColor}20;
        }
        .ProseMirror .selectedCell::after {
          content: none;
        }
        /* Table resize handles */
        .ProseMirror .column-resize-handle {
          position: absolute;
          right: -2px;
          top: 0;
          bottom: 0;
          width: 4px;
          background-color: ${designSettings.accentColor};
          pointer-events: none;
        }
        .ProseMirror.resize-cursor {
          cursor: col-resize;
        }
      `}</style>
    </div>
  );
}

// ============================================================================
// Toolbar Button
// ============================================================================

interface ToolbarButtonProps {
  onClick: () => void;
  active?: boolean;
  title: string;
  children: React.ReactNode;
}

function ToolbarButton({ onClick, active = false, title, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`px-2.5 py-1.5 rounded text-sm font-medium transition-colors ${
        active ? 'bg-primary/15 text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
      }`}
    >
      {children}
    </button>
  );
}

// ============================================================================
// Toggle Option Component
// ============================================================================

function ToggleOption({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <label className="flex items-center justify-between cursor-pointer group py-1">
      <span className="text-sm text-foreground/80 group-hover:text-foreground">
        {label}
      </span>
      <div
        className={`
          relative w-9 h-5 rounded-full transition-colors cursor-pointer
          ${checked ? 'bg-primary' : 'bg-muted-foreground/30'}
        `}
        onClick={onChange}
      >
        <div
          className={`
            absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform
            ${checked ? 'translate-x-4' : 'translate-x-0.5'}
          `}
        />
      </div>
    </label>
  );
}

// ============================================================================
// Preset Thumbnail Component
// ============================================================================

function PresetThumbnail({ presetId }: { presetId: ProposalPresetId }) {
  const thumbnails: Record<ProposalPresetId, ReactElement> = {
    classic: (
      <svg viewBox="0 0 100 140" className="w-full h-full">
        <rect x="5" y="5" width="25" height="8" rx="1" fill="currentColor" opacity={0.7} />
        <line x1="5" y1="18" x2="95" y2="18" stroke="currentColor" strokeWidth="0.5" opacity={0.3} />
        <rect x="5" y="24" width="60" height="6" rx="1" fill="currentColor" opacity={0.4} />
        <rect x="5" y="36" width="40" height="20" rx="2" fill="currentColor" opacity={0.08} stroke="currentColor" strokeWidth="0.5" strokeOpacity={0.3} />
        <rect x="5" y="62" width="8" height="8" rx="4" fill="currentColor" opacity={0.6} />
        <rect x="18" y="64" width="50" height="4" fill="currentColor" opacity={0.3} />
        <rect x="5" y="76" width="90" height="15" fill="currentColor" opacity={0.05} />
        <rect x="5" y="96" width="8" height="8" rx="4" fill="currentColor" opacity={0.6} />
        <rect x="18" y="98" width="45" height="4" fill="currentColor" opacity={0.3} />
        <line x1="5" y1="132" x2="95" y2="132" stroke="currentColor" strokeWidth="0.3" opacity={0.2} />
      </svg>
    ),
    modern: (
      <svg viewBox="0 0 100 140" className="w-full h-full">
        <rect x="0" y="0" width="100" height="4" fill="currentColor" opacity={0.8} />
        <rect x="8" y="12" width="20" height="8" rx="1" fill="currentColor" opacity={0.5} />
        <rect x="8" y="28" width="84" height="18" rx="4" fill="currentColor" opacity={0.06} />
        <rect x="15" y="33" width="50" height="4" fill="currentColor" opacity={0.4} />
        <rect x="8" y="52" width="40" height="20" rx="4" fill="currentColor" opacity={0.08} />
        <rect x="52" y="52" width="40" height="20" rx="4" fill="currentColor" opacity={0.08} />
        <rect x="8" y="78" width="84" height="20" rx="4" fill="currentColor" opacity={0.04} />
        <rect x="0" y="130" width="100" height="10" fill="currentColor" opacity={0.05} />
      </svg>
    ),
    minimal: (
      <svg viewBox="0 0 100 140" className="w-full h-full">
        <rect x="35" y="10" width="30" height="8" rx="1" fill="currentColor" opacity={0.4} />
        <line x1="40" y1="24" x2="60" y2="24" stroke="currentColor" strokeWidth="0.5" opacity={0.3} />
        <rect x="20" y="32" width="60" height="5" rx="1" fill="currentColor" opacity={0.3} />
        <rect x="30" y="42" width="40" height="3" rx="1" fill="currentColor" opacity={0.2} />
        <rect x="15" y="60" width="30" height="3" fill="currentColor" opacity={0.25} />
        <rect x="15" y="68" width="70" height="2" fill="currentColor" opacity={0.1} />
        <rect x="15" y="90" width="28" height="3" fill="currentColor" opacity={0.25} />
        <rect x="15" y="98" width="70" height="2" fill="currentColor" opacity={0.1} />
        <line x1="30" y1="125" x2="70" y2="125" stroke="currentColor" strokeWidth="0.3" opacity={0.2} />
      </svg>
    ),
    elegant: (
      <svg viewBox="0 0 100 140" className="w-full h-full">
        <rect x="8" y="8" width="30" height="6" rx="1" fill="currentColor" opacity={0.5} />
        <rect x="72" y="8" width="20" height="10" rx="2" fill="currentColor" opacity={0.7} />
        <rect x="8" y="24" width="84" height="2" fill="currentColor" opacity={0.15} />
        <rect x="20" y="34" width="60" height="5" fill="currentColor" opacity={0.35} />
        <rect x="35" y="42" width="30" height="1" fill="currentColor" opacity={0.5} />
        <rect x="6" y="52" width="2" height="18" fill="currentColor" opacity={0.6} />
        <rect x="12" y="52" width="35" height="18" fill="currentColor" opacity={0.05} />
        <rect x="8" y="78" width="10" height="10" rx="2" fill="currentColor" opacity={0.15} />
        <rect x="22" y="80" width="40" height="3" fill="currentColor" opacity={0.3} />
        <circle cx="50" cy="132" r="2" fill="currentColor" opacity={0.4} />
      </svg>
    ),
    professional: (
      <svg viewBox="0 0 100 140" className="w-full h-full">
        <rect x="5" y="5" width="20" height="12" rx="1" fill="currentColor" opacity={0.4} />
        <rect x="60" y="5" width="35" height="18" fill="currentColor" opacity={0.8} />
        <line x1="5" y1="28" x2="95" y2="28" stroke="currentColor" strokeWidth="1.5" opacity={0.8} />
        <rect x="5" y="34" width="90" height="22" fill="currentColor" opacity={0.04} stroke="currentColor" strokeWidth="0.3" strokeOpacity={0.2} />
        <rect x="5" y="62" width="90" height="5" fill="currentColor" opacity={0.7} />
        <rect x="5" y="88" width="90" height="6" fill="currentColor" opacity={0.08} />
        <rect x="3" y="88" width="2" height="6" fill="currentColor" opacity={0.6} />
        <rect x="0" y="130" width="100" height="10" fill="currentColor" opacity={0.8} />
      </svg>
    ),
    creative: (
      <svg viewBox="0 0 100 140" className="w-full h-full">
        <rect x="0" y="0" width="10" height="140" fill="currentColor" opacity={0.8} />
        <rect x="18" y="10" width="25" height="4" rx="1" fill="currentColor" opacity={0.5} />
        <rect x="16" y="22" width="2" height="16" fill="currentColor" opacity={0.6} />
        <rect x="22" y="24" width="55" height="5" fill="currentColor" opacity={0.4} />
        <rect x="22" y="32" width="35" height="3" fill="currentColor" opacity={0.2} />
        <line x1="18" y1="48" x2="92" y2="48" stroke="currentColor" strokeWidth="0.3" opacity={0.2} />
        <rect x="18" y="72" width="14" height="14" rx="3" fill="currentColor" opacity={0.7} />
        <rect x="36" y="74" width="45" height="4" fill="currentColor" opacity={0.3} />
        <rect x="18" y="94" width="14" height="14" rx="3" fill="currentColor" opacity={0.7} />
        <rect x="36" y="96" width="40" height="4" fill="currentColor" opacity={0.3} />
        <circle cx="22" cy="128" r="3" fill="currentColor" opacity={0.5} />
      </svg>
    ),
  };

  return thumbnails[presetId] || thumbnails.classic;
}

export default ProposalEditorTab;
