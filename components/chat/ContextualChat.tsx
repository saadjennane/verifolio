'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import { Send, Mic } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { useTabsStore, type EntityType } from '@/lib/stores/tabs-store';
import { useContextStore } from '@/lib/stores/context-store';
import { useCurrentContext } from '@/lib/hooks/useCurrentContext';
import { useTriggerRefresh } from '@/lib/hooks/useRefreshTrigger';
import {
  useProactiveSuggestions,
  type ScreenSuggestion,
} from '@/lib/hooks/useProactiveSuggestions';
import { ChatModeButton } from '@/components/chat/ChatModeButton';
import { WorkingBlock } from '@/components/chat/WorkingBlock';
import { PendingActionCard } from '@/components/chat/PendingActionCard';
import { ProactiveSuggestionsList } from '@/components/chat/ProactiveSuggestion';
import { contextIdToString, type PendingAction } from '@/lib/chat/context';
import { initialWorkingState, type WorkingState } from '@/lib/chat/working';

// Interface pour les entités créées retournées par l'API
interface EntityCreated {
  type: string;
  id: string;
  title: string;
}

// Limite de caractères pour les messages
const MAX_MESSAGE_LENGTH = 1000;

/**
 * Parse simple markdown (bold, italic, lists) to React elements
 */
function parseSimpleMarkdown(text: string): React.ReactNode {
  // Split by lines to handle lists
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];

  lines.forEach((line, lineIndex) => {
    // Check if it's a list item (- or *)
    const listMatch = line.match(/^(\s*)[-*]\s+(.+)$/);
    if (listMatch) {
      const [, indent, content] = listMatch;
      const indentLevel = Math.floor(indent.length / 2);
      elements.push(
        <div key={lineIndex} className="flex gap-2" style={{ marginLeft: indentLevel * 16 }}>
          <span className="text-muted-foreground">•</span>
          <span>{parseInlineMarkdown(content)}</span>
        </div>
      );
    } else if (line.trim() === '') {
      // Empty line
      elements.push(<div key={lineIndex} className="h-2" />);
    } else {
      // Regular line
      elements.push(
        <div key={lineIndex}>{parseInlineMarkdown(line)}</div>
      );
    }
  });

  return <>{elements}</>;
}

/**
 * Parse inline markdown (bold, italic) within a line
 */
function parseInlineMarkdown(text: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let key = 0;

  // Pattern for **bold** and *italic*
  const pattern = /(\*\*(.+?)\*\*|\*(.+?)\*)/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    // Add text before match
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    // Add formatted text
    if (match[2]) {
      // Bold **text**
      parts.push(<strong key={key++} className="font-semibold">{match[2]}</strong>);
    } else if (match[3]) {
      // Italic *text*
      parts.push(<em key={key++}>{match[3]}</em>);
    }

    lastIndex = pattern.lastIndex;
  }

  // Add remaining text
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? <>{parts}</> : text;
}

// Détecter l'intention de l'utilisateur pour afficher des étapes préliminaires
function detectPreliminarySteps(message: string): string[] {
  const lower = message.toLowerCase();

  // Modification de client (email, téléphone, etc.) - doit être AVANT création
  // "Ajoute le mail X au client Y" = modification, pas création
  if (lower.includes('client') &&
      (lower.includes('mail') || lower.includes('email') || lower.includes('téléphone') ||
       lower.includes('telephone') || lower.includes('adresse'))) {
    return [
      'Analyse de la demande',
      'Recherche du client',
      'Mise à jour du client',
    ];
  }

  // Création de client avec champs personnalisés (ICE, SIRET)
  // "Crée un client X avec ICE Y" = création avec custom fields
  if ((lower.includes('crée') || lower.includes('créer') || lower.includes('ajoute un client') || lower.includes('ajoute le client')) &&
      lower.includes('client') &&
      (lower.includes('ice') || lower.includes('siret'))) {
    return [
      'Analyse de la demande',
      'Vérification du client existant',
      'Création du client',
      'Ajout des champs personnalisés',
    ];
  }

  // Création de client simple
  // "Crée un client X" ou "Ajoute un client X"
  if ((lower.includes('crée') || lower.includes('créer') || lower.includes('ajoute un client') || lower.includes('ajoute le client')) &&
      lower.includes('client')) {
    return [
      'Analyse de la demande',
      'Vérification du client existant',
      'Création du client',
    ];
  }

  // Création de devis
  if ((lower.includes('crée') || lower.includes('créer')) &&
      (lower.includes('devis') || lower.includes('quote'))) {
    return [
      'Analyse de la demande',
      'Recherche du client',
      'Création du devis',
    ];
  }

  // Création de facture
  if ((lower.includes('crée') || lower.includes('créer')) &&
      lower.includes('facture')) {
    return [
      'Analyse de la demande',
      'Recherche du client',
      'Création de la facture',
    ];
  }

  // Modification/mise à jour générique
  if (lower.includes('modif') || lower.includes('change') || lower.includes('met à jour')) {
    return ['Analyse de la demande', 'Mise à jour des données'];
  }

  // Questions/recherches
  if (lower.includes('?') || lower.includes('combien') || lower.includes('liste') || lower.includes('montre')) {
    return ['Recherche des données'];
  }

  return [];
}

// Détecter si un message demande une confirmation
function detectConfirmationRequest(content: string): { detected: boolean; options: string[] } {
  // Patterns de demande de confirmation
  const confirmPatterns = [
    /\(Oui\s*\/\s*Non\)/i,
    /\(Oui\s*\/\s*Modifier\s*\/\s*Non\)/i,
    /\(Oui\s*\/\s*Non\s*\/\s*Modifier\)/i,
    /Confirmer.*\?\s*\(Oui/i,
    /Je vais (créer|modifier|supprimer|envoyer).*Confirmer/i,
  ];

  const hasConfirmRequest = confirmPatterns.some(p => p.test(content));

  if (hasConfirmRequest) {
    // Déterminer les options disponibles
    if (/Modifier/i.test(content)) {
      return { detected: true, options: ['Oui', 'Non', 'Modifier'] };
    }
    return { detected: true, options: ['Oui', 'Non'] };
  }

  return { detected: false, options: [] };
}

/**
 * ChatPanel avec gestion de contexte basée sur l'URL
 * Chaque page/entité a son propre historique de conversation
 */
export function ContextualChat() {
  // Hydration guard - wait for client-side hydration
  const [isHydrated, setIsHydrated] = useState(false);
  useEffect(() => {
    setIsHydrated(true);
  }, []);

  const { chatPanelOpen, chatPanelWidth, setChatPanelWidth, openTab } = useTabsStore();
  const triggerRefresh = useTriggerRefresh();

  // Context management
  const {
    contextId,
    contextLabel,
    messages,
    mode,
    working: contextWorking,
  } = useCurrentContext();

  const {
    addMessage,
    updateLastMessage,
    updateMessage,
    clearMessages,
    setWorking,
  } = useContextStore();

  // Proactive suggestions (screen-based)
  const {
    suggestions,
    loading: suggestionsLoading,
    dismissSuggestion,
  } = useProactiveSuggestions(contextId);

  // Local state
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [localWorking, setLocalWorking] = useState<WorkingState>(initialWorkingState);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [errorMessageIds, setErrorMessageIds] = useState<Set<string>>(new Set());

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Sync local working with context working (from store to local)
  // Only sync steps and isActive, NOT isCollapsed (which is UI-only state)
  useEffect(() => {
    if (contextWorking) {
      setLocalWorking(prev => ({
        ...contextWorking,
        isCollapsed: prev.isCollapsed, // Preserve local collapse state
      }));
    } else {
      setLocalWorking(prev => ({
        ...initialWorkingState,
        isCollapsed: prev.isCollapsed, // Preserve local collapse state
      }));
    }
  }, [contextWorking]);

  // Sync local working to store (from local to store) - avoids calling setWorking inside setLocalWorking
  const prevLocalWorkingRef = useRef<WorkingState>(initialWorkingState);
  useEffect(() => {
    // Only sync if localWorking changed (excluding isCollapsed which is UI-only)
    const prevWithoutCollapse = { ...prevLocalWorkingRef.current, isCollapsed: false };
    const currWithoutCollapse = { ...localWorking, isCollapsed: false };

    if (JSON.stringify(prevWithoutCollapse) !== JSON.stringify(currWithoutCollapse)) {
      prevLocalWorkingRef.current = localWorking;
      // Only update store if we're in a working state that we initiated
      if (localWorking.isActive || localWorking.steps.length > 0) {
        setWorking(localWorking);
      }
    }
  }, [localWorking, setWorking]);

  // Improved scroll to bottom
  const scrollToBottom = useCallback(() => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, []);

  useEffect(() => {
    // Petit délai pour laisser le DOM se mettre à jour
    const timer = setTimeout(scrollToBottom, 50);
    return () => clearTimeout(timer);
  }, [messages, scrollToBottom]);

  // Resize handling with min/max constraints
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isResizing) return;
      const newWidth = Math.max(280, Math.min(600, window.innerWidth - e.clientX));
      setChatPanelWidth(newWidth);
    },
    [isResizing, setChatPanelWidth]
  );

  const handleMouseUp = useCallback(() => {
    setIsResizing(false);
  }, []);

  useEffect(() => {
    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    } else {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);

  // Working state helpers
  const startWorking = (steps: string[]) => {
    const newWorking: WorkingState = {
      isActive: true,
      isCollapsed: false,
      steps: steps.map((label, index) => ({
        id: `step-${Date.now()}-${index}`,
        label,
        status: index === 0 ? 'in_progress' : 'pending',
      })),
      contextId: contextId ? contextIdToString(contextId) : null,
    };
    setLocalWorking(newWorking);
  };

  const completeCurrentStep = useCallback(() => {
    setLocalWorking(prev => {
      const steps = [...prev.steps];
      const currentIndex = steps.findIndex((s) => s.status === 'in_progress');

      if (currentIndex >= 0 && currentIndex < steps.length - 1) {
        steps[currentIndex] = { ...steps[currentIndex], status: 'completed' };
        steps[currentIndex + 1] = { ...steps[currentIndex + 1], status: 'in_progress' };
      } else if (currentIndex >= 0) {
        steps[currentIndex] = { ...steps[currentIndex], status: 'completed' };
      }

      return {
        ...prev,
        steps,
        isActive: steps.some((s) => s.status === 'in_progress' || s.status === 'pending'),
      };
    });
  }, []);

  const stopWorking = useCallback(() => {
    setLocalWorking(prev => ({
      ...prev,
      isActive: false,
      steps: prev.steps.map((step) =>
        step.status === 'in_progress' || step.status === 'pending'
          ? { ...step, status: 'cancelled' as const }
          : step
      ),
    }));
  }, []);

  const clearWorking = useCallback(() => {
    setLocalWorking(initialWorkingState);
  }, []);

  const toggleWorkingCollapse = useCallback(() => {
    setLocalWorking(prev => ({ ...prev, isCollapsed: !prev.isCollapsed }));
  }, []);

  // Handle accepting a proactive suggestion
  const handleAcceptSuggestion = async (suggestion: ScreenSuggestion) => {
    dismissSuggestion(suggestion.id);
    const prompt = suggestion.prompt;
    setInput(prompt);

    setTimeout(() => {
      const form = document.querySelector('form');
      if (form) {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    }, 100);
  };

  // Handle clearing messages with confirmation
  const handleClearMessages = () => {
    if (showClearConfirm) {
      clearMessages();
      setShowClearConfirm(false);
      setErrorMessageIds(new Set());
    } else {
      setShowClearConfirm(true);
      setTimeout(() => setShowClearConfirm(false), 3000);
    }
  };

  // Envoyer une réponse rapide (pour les boutons de confirmation)
  const handleConfirmAction = async (
    messageId: string,
    action: PendingAction,
    args: Record<string, unknown>
  ) => {
    updateMessage(messageId, { pendingAction: { ...action, args, status: 'running', error: undefined } });
    try {
      if (!action.token) {
        throw new Error('Cette proposition a expiré : redemandez-la à l’assistant.');
      }
      const res = await fetch('/api/chat/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: action.token, args }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || "L'action a échoué");
      }
      updateMessage(messageId, {
        content: data.message,
        pendingAction: { ...action, args, status: 'done' },
      });
      if (/invoice/.test(action.tool) || action.args.entity_type === 'invoice') triggerRefresh('invoices');
      if (/quote/.test(action.tool) || action.args.entity_type === 'quote') triggerRefresh('quotes');
    } catch (error) {
      updateMessage(messageId, {
        pendingAction: {
          ...action,
          args,
          status: 'error',
          error: error instanceof Error ? error.message : "L'action a échoué",
        },
      });
    }
  };

  const handleCancelAction = (messageId: string, action: PendingAction) => {
    updateMessage(messageId, {
      content: `${describePendingAction(action.tool, action.args)} (annulé, rien n'a été envoyé)`,
      pendingAction: { ...action, status: 'cancelled' },
    });
  };

  const handleQuickReply = useCallback((reply: string) => {
    setInput(reply);
    // Soumettre après un court délai pour que l'état soit mis à jour
    setTimeout(() => {
      const form = document.querySelector('form');
      if (form) {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    }, 50);
  }, []);

  // Vérifier si le dernier message demande une confirmation
  const lastAssistantMessage = messages.filter(m => m.role === 'assistant').slice(-1)[0];
  const confirmationRequest = lastAssistantMessage
    ? detectConfirmationRequest(lastAssistantMessage.content)
    : { detected: false, options: [] };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userContent = input.trim().slice(0, MAX_MESSAGE_LENGTH);
    addMessage({ role: 'user', content: userContent });
    setInput('');
    setLoading(true);

    // Détecter et afficher immédiatement les étapes préliminaires
    const preliminarySteps = detectPreliminarySteps(userContent);
    let stepIndex = 0;
    let progressInterval: NodeJS.Timeout | null = null;

    if (preliminarySteps.length > 0) {
      // Créer les étapes avec la première en cours
      const workingState: WorkingState = {
        isActive: true,
        isCollapsed: false,
        steps: preliminarySteps.map((label, index) => ({
          id: `step-${Date.now()}-${index}`,
          label,
          status: index === 0 ? 'in_progress' : 'pending',
        })),
        contextId: contextId ? contextIdToString(contextId) : null,
      };
      setLocalWorking(workingState);

      // Progresser automatiquement toutes les 1.5s
      progressInterval = setInterval(() => {
        stepIndex++;
        if (stepIndex < preliminarySteps.length) {
          setLocalWorking(prev => {
            const newSteps = prev.steps.map((s, i) => ({
              ...s,
              status: i < stepIndex ? 'completed' as const :
                      i === stepIndex ? 'in_progress' as const : 'pending' as const
            }));
            return { ...prev, steps: newSteps };
          });
        }
      }, 1500);
    }

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userContent,
          history: messages.map((m) => ({ role: m.role, content: m.content })),
          mode,
          contextId: contextId ? contextIdToString(contextId) : null,
          stream: true, // Activer le streaming pour une meilleure UX
        }),
      });

      // Arrêter la progression automatique
      if (progressInterval) {
        clearInterval(progressInterval);
      }

      // Compléter toutes les étapes préliminaires et garder collapsed
      if (preliminarySteps.length > 0) {
        setLocalWorking(prev => {
          const newSteps = prev.steps.map(s => ({ ...s, status: 'completed' as const }));
          return { ...prev, steps: newSteps, isActive: false, isCollapsed: true };
        });
      }

      // Vérifier si c'est une réponse streamée (SSE)
      const contentType = response.headers.get('content-type');
      if (contentType?.includes('text/event-stream') && response.body) {
        // Traitement du stream SSE
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let streamedContent = '';
        let messageId: string | null = null;
        let metadata: {
          workingSteps?: string[];
          entitiesCreated?: EntityCreated[];
          tabsToOpen?: Array<{ type: string; path: string; title: string; entityId: string }>;
        } = {};

        let streamError: string | null = null;
        let stopped = false;
        let buffer = '';
        let usedLiveSteps = false;

        const handleEvent = async (parsed: Record<string, unknown>) => {
          if (parsed.type === 'metadata') {
            // Métadonnées (entitiesCreated, tabsToOpen ; workingSteps pour l'ancien format)
            metadata = parsed as typeof metadata;
            const steps = parsed.workingSteps as string[] | undefined;
            if (steps && steps.length > 0 && preliminarySteps.length === 0 && !usedLiveSteps) {
              startWorking(steps);
              for (let i = 0; i < steps.length; i++) {
                await new Promise((resolve) => setTimeout(resolve, 300));
                completeCurrentStep();
              }
            }
          } else if (parsed.type === 'step') {
            // Étape en direct : un outil vient de démarrer
            usedLiveSteps = true;
            const label = String(parsed.label || '');
            setLocalWorking(prev => ({
              ...prev,
              isActive: true,
              isCollapsed: false,
              steps: [
                ...prev.steps.map(st => ({ ...st, status: 'completed' as const })),
                { id: `live-${Date.now()}-${prev.steps.length}`, label, status: 'in_progress' as const },
              ],
            }));
          } else if (parsed.type === 'text') {
            streamedContent += String(parsed.content || '');
            if (!messageId) {
              // Premier morceau de texte : créer le message
              messageId = Date.now().toString();
              addMessage({ role: 'assistant', content: streamedContent });
            } else {
              updateLastMessage(streamedContent);
            }
          } else if (parsed.type === 'confirm' && parsed.tool) {
            // L'agent propose une action à valider : carte de confirmation
            const tool = String(parsed.tool);
            const args = (parsed.args || {}) as Record<string, unknown>;
            addMessage({
              role: 'assistant',
              content: describePendingAction(tool, args),
              pendingAction: { tool, args, mode, token: parsed.confirmToken as string | undefined, status: 'pending' },
            });
            stopped = true;
          } else if (parsed.type === 'forbidden') {
            addMessage({ role: 'assistant', content: String(parsed.message || '') });
            stopped = true;
          } else if (parsed.type === 'error') {
            streamError = String(parsed.message || "Erreur de communication avec l'assistant");
          }
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            // Un événement peut arriver coupé en deux : on garde la fin incomplète
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              if (!line.startsWith('data: ')) continue;
              const data = line.slice(6);
              if (data === '[DONE]') continue;
              let parsed: Record<string, unknown>;
              try {
                parsed = JSON.parse(data);
              } catch {
                continue; // ligne illisible : ignorée
              }
              await handleEvent(parsed);
            }
          }
        } finally {
          reader.releaseLock();
        }

        // Étapes en direct terminées
        if (usedLiveSteps) {
          setLocalWorking(prev => ({
            ...prev,
            isActive: false,
            isCollapsed: true,
            steps: prev.steps.map(st => ({ ...st, status: 'completed' as const })),
          }));
        }

        if (streamError) throw new Error(streamError);
        if (stopped) return;

        // Traiter les entités créées et onglets après le stream
        if (metadata.entitiesCreated && metadata.entitiesCreated.length > 0) {
          const entities = metadata.entitiesCreated;
          const refreshedTypes = new Set<string>();
          for (const entity of entities) {
            if (!refreshedTypes.has(entity.type)) {
              triggerRefresh(entity.type as EntityType);
              refreshedTypes.add(entity.type);
            }
          }

          const firstEntity = entities[0];
          if (firstEntity) {
            const typeToPath: Record<string, string> = {
              clients: '/clients',
              invoices: '/invoices',
              quotes: '/quotes',
              deals: '/deals',
              missions: '/missions',
              proposals: '/proposals',
              briefs: '/briefs',
              contacts: '/contacts',
              reviews: '/reviews',
            };

            const basePath = typeToPath[firstEntity.type];
            if (basePath) {
              openTab(
                {
                  type: firstEntity.type.slice(0, -1) as 'client' | 'invoice' | 'quote' | 'deal' | 'mission' | 'proposal' | 'brief' | 'contact' | 'review',
                  path: `${basePath}/${firstEntity.id}`,
                  title: firstEntity.title,
                  entityId: firstEntity.id,
                },
                true
              );
            }
          }
        }

        if (metadata.tabsToOpen && metadata.tabsToOpen.length > 0) {
          for (const tab of metadata.tabsToOpen) {
            openTab(
              {
                type: tab.type as 'client' | 'invoice' | 'quote' | 'deal' | 'mission' | 'proposal' | 'brief' | 'contact' | 'supplier' | 'expense',
                path: tab.path,
                title: tab.title,
                entityId: tab.entityId,
              },
              true
            );
          }
        }
      } else {
        // Réponse JSON classique (fallback)
        const data = await response.json();

        // The agent proposes an action that needs the user's validation
        if (response.status === 403 && data.requiresConfirmation && data.tool) {
          const args = (data.args || {}) as Record<string, unknown>;
          addMessage({
            role: 'assistant',
            content: describePendingAction(data.tool, args),
            pendingAction: { tool: data.tool, args, mode, token: data.confirmToken, status: 'pending' },
          });
          return;
        }
        if (response.status === 403 && data.forbidden) {
          addMessage({ role: 'assistant', content: data.message });
          return;
        }

        if (!response.ok) {
          throw new Error(data.error || "Erreur de communication avec l'assistant");
        }

        // Si des étapes de travail supplémentaires sont retournées par l'API, les afficher
        if (data.workingSteps && data.workingSteps.length > 0 && preliminarySteps.length === 0) {
          startWorking(data.workingSteps);
          for (let i = 0; i < data.workingSteps.length; i++) {
            await new Promise((resolve) => setTimeout(resolve, 300));
            completeCurrentStep();
          }
        }

        addMessage({ role: 'assistant', content: data.message });

        // Gérer les entités créées : refresh + ouverture automatique
        if (data.entitiesCreated && data.entitiesCreated.length > 0) {
          const entities = data.entitiesCreated as EntityCreated[];

          // Déclencher le refresh pour chaque type d'entité modifié
          const refreshedTypes = new Set<string>();
          for (const entity of entities) {
            if (!refreshedTypes.has(entity.type)) {
              triggerRefresh(entity.type as EntityType);
              refreshedTypes.add(entity.type);
            }
          }

          // Ouvrir automatiquement la première entité créée dans un nouvel onglet
          const firstEntity = entities[0];
          if (firstEntity) {
            const typeToPath: Record<string, string> = {
              clients: '/clients',
              invoices: '/invoices',
              quotes: '/quotes',
              deals: '/deals',
              missions: '/missions',
              proposals: '/proposals',
              briefs: '/briefs',
              contacts: '/contacts',
              reviews: '/reviews',
            };

            const basePath = typeToPath[firstEntity.type];
            if (basePath) {
              openTab(
                {
                  type: firstEntity.type.slice(0, -1) as 'client' | 'invoice' | 'quote' | 'deal' | 'mission' | 'proposal' | 'brief' | 'contact' | 'review',
                  path: `${basePath}/${firstEntity.id}`,
                  title: firstEntity.title,
                  entityId: firstEntity.id,
                },
                true // permanent tab
              );
            }
          }
        }

        // Ouvrir les onglets demandés par le LLM via open_tab
        if (data.tabsToOpen && data.tabsToOpen.length > 0) {
          for (const tab of data.tabsToOpen) {
            openTab(
              {
                type: tab.type as 'client' | 'invoice' | 'quote' | 'deal' | 'mission' | 'proposal' | 'brief' | 'contact' | 'supplier' | 'expense',
                path: tab.path,
                title: tab.title,
                entityId: tab.entityId,
              },
              true // permanent tab
            );
          }
        }
      }

      // Ne pas clear les steps - les garder visibles en collapsed
    } catch (error) {
      console.error('Chat error:', error);
      if (progressInterval) {
        clearInterval(progressInterval);
      }
      clearWorking();

      const errorMessage = error instanceof Error
        ? error.message
        : "Désolé, une erreur s'est produite. Veuillez réessayer.";

      // Marquer ce message comme erreur
      const errorId = Date.now().toString();
      setErrorMessageIds((prev) => new Set([...prev, errorId]));

      addMessage({
        role: 'assistant',
        content: errorMessage,
      });
    } finally {
      setLoading(false);
    }
  };

  // Detecter si un message est une erreur (basé sur le contenu)
  const isErrorMessage = (content: string) => {
    const errorPatterns = [
      /erreur/i,
      /error/i,
      /désolé/i,
      /impossible/i,
      /échoué/i,
      /failed/i,
      /timeout/i,
      /problème de connexion/i,
    ];
    return errorPatterns.some((pattern) => pattern.test(content));
  };

  if (!chatPanelOpen) {
    return null;
  }

  return (
    <div
      ref={panelRef}
      className="flex flex-col bg-sidebar relative"
      style={{ width: chatPanelWidth, minWidth: 280, maxWidth: 600 }}
    >
      {/* Resize handle */}
      <div
        onMouseDown={handleMouseDown}
        className={`
          absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize
          hover:bg-primary/30 transition-colors
          ${isResizing ? 'bg-primary/50' : 'bg-transparent'}
        `}
        title="Redimensionner"
      />

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/50 bg-card/80 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-foreground">Assistant</h2>
          {contextLabel && (
            <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
              {contextLabel}
            </span>
          )}
        </div>
        <button
          onClick={handleClearMessages}
          className={`p-1.5 rounded-full transition-colors ${
            showClearConfirm
              ? 'bg-destructive/10 text-destructive hover:bg-destructive/20'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
          title={showClearConfirm ? 'Cliquez pour confirmer' : 'Nouvelle conversation'}
          aria-label={showClearConfirm ? 'Confirmer la suppression' : 'Nouvelle conversation'}
        >
          {showClearConfirm ? (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          ) : (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
          )}
        </button>
      </div>

      {/* Messages - Bubble Style */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto p-4 space-y-3"
        style={{ scrollBehavior: 'smooth' }}
      >
        {isHydrated && messages.map((message) => {
          const isError = message.role === 'assistant' && isErrorMessage(message.content);
          const isUser = message.role === 'user';

          if (message.pendingAction) {
            const action = message.pendingAction;
            return (
              <div key={message.id} className="flex flex-col items-start gap-1.5">
                <PendingActionCard
                  action={action}
                  onConfirm={(args) => handleConfirmAction(message.id, action, args)}
                  onCancel={() => handleCancelAction(message.id, action)}
                />
                {action.status === 'done' && (
                  <p className="px-1 text-xs text-muted-foreground">{message.content}</p>
                )}
              </div>
            );
          }

          return (
            <div
              key={message.id}
              className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`
                  max-w-[80%] rounded-[20px] px-4 py-2.5 text-sm shadow-sm
                  ${
                    isError
                      ? 'bg-destructive/10 text-destructive rounded-bl-[4px]'
                      : isUser
                      ? 'bg-primary text-primary-foreground rounded-br-[4px]'
                      : 'bg-card text-card-foreground rounded-bl-[4px] border border-border/50'
                  }
                `}
              >
                {isError && (
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="text-xs font-medium">Erreur</span>
                  </div>
                )}
                {isUser ? (
                  <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
                ) : (
                  <div className="leading-relaxed">{parseSimpleMarkdown(message.content)}</div>
                )}
              </div>
            </div>
          );
        })}

        {/* Proactive Suggestions */}
        {isHydrated && !loading && !localWorking.isActive && (suggestions.length > 0 || suggestionsLoading) && (
          <ProactiveSuggestionsList
            suggestions={suggestions}
            onAccept={handleAcceptSuggestion}
            onDismiss={dismissSuggestion}
            loading={suggestionsLoading}
          />
        )}

        {/* Working Block */}
        {localWorking.steps.length > 0 && (
          <WorkingBlock
            steps={localWorking.steps}
            isCollapsed={localWorking.isCollapsed}
            onToggleCollapse={toggleWorkingCollapse}
            onStop={() => {
              stopWorking();
              addMessage({
                role: 'assistant',
                content: 'Action interrompue.',
              });
            }}
          />
        )}

        {/* Boutons de confirmation rapide - Bubble Style */}
        {isHydrated && confirmationRequest.detected && !loading && (
          <div className="flex justify-center flex-wrap gap-2 pt-2">
            {confirmationRequest.options.map((option) => (
              <button
                key={option}
                onClick={() => handleQuickReply(option)}
                className={`px-4 py-2 text-sm font-medium rounded-full shadow-sm transition-all hover:scale-105 ${
                  option === 'Oui'
                    ? 'bg-green-500 hover:bg-green-600 text-white'
                    : option === 'Non'
                    ? 'bg-destructive hover:bg-destructive/90 text-destructive-foreground'
                    : 'bg-card hover:bg-muted text-foreground border border-border'
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        )}

        {/* Loading indicator - Bubble Style */}
        {loading && !localWorking.isActive && (
          <div className="flex justify-start">
            <div className="bg-card rounded-[20px] rounded-bl-[4px] px-4 py-3 shadow-sm border border-border/50">
              <div className="flex items-center gap-2">
                <div className="flex gap-1">
                  <span
                    className="w-2 h-2 bg-primary rounded-full animate-bounce"
                    style={{ animationDelay: '0ms' }}
                  />
                  <span
                    className="w-2 h-2 bg-primary rounded-full animate-bounce"
                    style={{ animationDelay: '150ms' }}
                  />
                  <span
                    className="w-2 h-2 bg-primary rounded-full animate-bounce"
                    style={{ animationDelay: '300ms' }}
                  />
                </div>
                <span className="text-xs text-muted-foreground">En cours...</span>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input - Bubble Style 2 lignes */}
      <div className="p-3 bg-card/80 backdrop-blur-sm border-t border-border/50">
        <form onSubmit={handleSubmit}>
          <div className="bg-muted rounded-2xl border border-border/50 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20 transition-all overflow-hidden">
            {/* Ligne 1: Textarea */}
            <div className="px-4 pt-3 pb-2">
              <textarea
                value={input}
                onChange={(e) => {
                  setInput(e.target.value.slice(0, MAX_MESSAGE_LENGTH));
                  e.target.style.height = 'auto';
                  e.target.style.height = Math.min(e.target.scrollHeight, 100) + 'px';
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (input.trim() && !loading) {
                      handleSubmit(e);
                    }
                  }
                }}
                placeholder="Ask anything"
                maxLength={MAX_MESSAGE_LENGTH}
                rows={1}
                className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none resize-none"
                style={{ minHeight: '24px', maxHeight: '100px' }}
                disabled={loading}
                aria-label="Message à envoyer"
              />
            </div>

            {/* Ligne 2: Boutons */}
            <div className="flex items-center justify-between px-3 pb-2">
              {/* Gauche: Mode button */}
              <ChatModeButton compact />

              {/* Droite: Audio + Send */}
              <div className="flex items-center gap-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-background/50 transition-colors"
                      disabled
                      aria-label="Audio (bientôt disponible)"
                    >
                      <Mic className="w-5 h-5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={8}>
                    Audio (bientôt)
                  </TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="submit"
                      disabled={!input.trim() || loading}
                      className={`p-1.5 rounded-full transition-all ${
                        input.trim() && !loading
                          ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                          : 'bg-muted-foreground/20 text-muted-foreground cursor-not-allowed'
                      }`}
                      aria-label="Envoyer"
                    >
                      <Send className="w-5 h-5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={8}>
                    Envoyer
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>

          {/* Character count */}
          {input.length > MAX_MESSAGE_LENGTH * 0.8 && (
            <div className="flex justify-end mt-1 px-2">
              <span
                className={`text-xs ${
                  input.length >= MAX_MESSAGE_LENGTH ? 'text-destructive' : 'text-muted-foreground'
                }`}
              >
                {input.length}/{MAX_MESSAGE_LENGTH}
              </span>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

/** History text for a proposed action (what the model sees on the next turn) */
function describePendingAction(tool: string, args: Record<string, unknown>): string {
  if (tool === 'send_email' || tool === 'send_custom_email' || tool === 'reply_email') {
    const to = String(args.to_email ?? args.to ?? '');
    return `Brouillon d'e-mail à ${to} — objet : « ${String(args.subject ?? '')} ».\n\n${String(args.body ?? '')}`;
  }
  if (tool === 'create_calendar_event') {
    return `Rendez-vous proposé : « ${String(args.title ?? '')} » le ${String(args.start ?? '')}${args.attendees ? ` avec ${String(args.attendees)}` : ''}, en attente de validation.`;
  }
  return `Action proposée : ${tool}, en attente de confirmation.`;
}
