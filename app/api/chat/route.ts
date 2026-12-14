import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { getAnthropicClient } from '@/lib/llm/claude/client';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { getSystemPromptWithMode, getDynamicContextBlock } from '@/lib/llm/prompt';
import { ToolName } from '@/lib/llm/tools';
import { executeToolCall } from '@/lib/llm/router';
import { getStepLabelFromTool } from '@/lib/chat/working';
import { ChatRequestSchema, ContextIdSchema, ToolCallSchema, ToolResultSchema } from '@/lib/llm/schemas';
import { getAgentTools, runAgent } from '@/lib/llm/claude/agent';
import { buildPromptV2, isPromptV2Enabled } from '@/lib/llm/prompt/v2';
import { pickChatModel } from '@/lib/llm/claude/models';
import { createConfirmToken } from '@/lib/chat/confirm-token';

// The agent loop can run several model calls and tools (PDF, Gmail)
export const maxDuration = 120;

const MODEL_TIMEOUT_MS = 60000;
const TOOL_TIMEOUT_MS = 30000;
const TOTAL_TIMEOUT_MS = 90000;

const encoder = new TextEncoder();

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`TIMEOUT: ${label}`)), ms);
    promise
      .then((val) => {
        clearTimeout(timeout);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timeout);
        reject(err);
      });
  });
}

function parseContextIdString(contextId: string | null | undefined) {
  if (!contextId) return null;
  const [type, ...rest] = contextId.split(':');
  const id = rest.join(':') || undefined;
  const parsed = ContextIdSchema.safeParse({ type, id });
  if (!parsed.success) {
    return null;
  }
  return parsed.data;
}

/** Same SSE events as before (metadata, text, [DONE]) so the chat UI is unchanged. */
function createStreamResponse(
  text: string,
  metadata: {
    workingSteps?: string[];
    entitiesCreated?: Array<{ type: string; id: string; title: string }>;
    tabsToOpen?: Array<{ type: string; path: string; title: string; entityId: string }>;
  }
): Response {
  const stream = new ReadableStream({
    start(controller) {
      const send = (payload: unknown) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      send({ type: 'metadata', ...metadata });
      // Small chunks keep the progressive display of the UI
      const chunks = text.match(/[\s\S]{1,400}(\s|$)/g) || [text];
      for (const chunk of chunks) send({ type: 'text', content: chunk });
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}

// Interface pour les résultats d'exécution avec étapes
interface ToolExecutionResult {
  id: string;
  result: string;
  toolName: string;
  stepLabel: string;
  entityCreated?: {
    type: string;
    id: string;
    title: string;
  };
  tabToOpen?: {
    type: string;
    path: string;
    title: string;
    entityId: string;
  };
}

// Mapping des tools vers les types d'entité à rafraîchir
const TOOL_TO_ENTITY_TYPE: Record<string, string> = {
  create_client: 'clients',
  create_contact: 'contacts',
  create_deal: 'deals',
  update_deal_status: 'deals',
  create_mission: 'missions',
  update_mission_status: 'missions',
  create_quote: 'quotes',
  create_invoice: 'invoices',
  convert_quote_to_invoice: 'invoices',
  mark_invoice_paid: 'invoices',
  create_proposal: 'proposals',
  set_proposal_status: 'proposals',
  create_brief: 'briefs',
  send_brief: 'briefs',
  create_review_request: 'reviews',
};

// Extraire les infos de l'entité créée depuis le message de résultat
function extractEntityFromResult(toolName: string, resultMessage: string): { id: string; title: string } | null {
  // Les messages de création contiennent généralement l'ID et le titre
  // Format typique: "Client créé avec succès: Acme Corp (ID: abc-123)"
  // ou: "Facture FA-001-26 créée pour client Acme"
  // ou: "Devis DEV-003-26 créé pour client Acme"

  // Pattern pour extraire ID UUID
  const uuidMatch = resultMessage.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i);
  if (!uuidMatch) return null;

  // Pattern pour extraire le titre selon le tool
  let title = 'Sans titre';
  if (toolName === 'create_client') {
    // "Client "Nom" créé" ou "Client créé: Nom"
    const nameMatch = resultMessage.match(/Client\s+[""«]?([^""»\n]+)[""»]?\s+créé/i) ||
                      resultMessage.match(/créé.*:\s*([^(\n]+)/i);
    if (nameMatch) title = nameMatch[1].trim();
  } else if (toolName === 'create_quote') {
    // Nouveau format: "DEV-003-26" ou "Devis DEV-003-26"
    // Ancien format: "DEV-0001"
    const numMatch = resultMessage.match(/(?:Devis\s+)?([A-Z]{2,4}-\d{2,4}(?:-\d{2})?)/i);
    if (numMatch) title = numMatch[1];
  } else if (toolName === 'create_invoice' || toolName === 'convert_quote_to_invoice') {
    // Nouveau format: "FA-003-26" ou "Facture FA-003-26"
    // Ancien format: "FAC-0001"
    const numMatch = resultMessage.match(/(?:Facture\s+)?([A-Z]{2,4}-\d{2,4}(?:-\d{2})?)/i);
    if (numMatch) title = numMatch[1];
  } else if (toolName === 'create_deal' || toolName === 'create_mission' || toolName === 'create_proposal') {
    const titleMatch = resultMessage.match(/[""«]([^""»\n]+)[""»]/);
    if (titleMatch) title = titleMatch[1];
  }

  return { id: uuidMatch[0], title };
}

// Exécuter un tool call (validé) et garder les infos utiles à l'interface
async function executeOneTool(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string | null,
  id: string,
  toolName: ToolName,
  input: Record<string, unknown>
): Promise<ToolExecutionResult> {
  const callValidation = ToolCallSchema.safeParse({ name: toolName, arguments: input });
  if (!callValidation.success) {
    throw new Error(`Arguments invalides pour ${toolName}`);
  }

  const args = callValidation.data.arguments;
  const stepLabel = getStepLabelFromTool(toolName, args);

  const result = await withTimeout(
    executeToolCall(supabase, userId, toolName, args),
    TOOL_TIMEOUT_MS,
    `Tool ${toolName}`
  );

  const parsedResult = ToolResultSchema.safeParse(result);
  if (!parsedResult.success) {
    throw new Error(`Résultat invalide pour ${toolName}`);
  }

  const entityType = TOOL_TO_ENTITY_TYPE[toolName];
  let entityCreated: ToolExecutionResult['entityCreated'] = undefined;
  if (entityType && parsedResult.data.success) {
    const entityInfo = extractEntityFromResult(toolName, parsedResult.data.message);
    if (entityInfo) {
      entityCreated = { type: entityType, id: entityInfo.id, title: entityInfo.title };
    }
  }

  let tabToOpen: ToolExecutionResult['tabToOpen'] = undefined;
  const resultData = parsedResult.data.data as Record<string, unknown> | undefined;
  if (resultData?.action === 'open_tab' && resultData?.tab) {
    const tab = resultData.tab as Record<string, string>;
    tabToOpen = { type: tab.type, path: tab.path, title: tab.title, entityId: tab.entityId };
  }

  return {
    id,
    result: parsedResult.data.message,
    toolName,
    stepLabel,
    entityCreated,
    tabToOpen,
  };
}

/** Token for /api/chat/confirm; without one the card shows an error instead of running */
function issueConfirmToken(
  tool: string,
  args: Record<string, unknown>,
  mode: 'plan' | 'auto' | 'demander',
  userId: string | null
): string | undefined {
  if (!userId) return undefined;
  try {
    return createConfirmToken({ tool, args, mode, userId });
  } catch (error) {
    console.error('[Chat API] Confirmation token unavailable:', error instanceof Error ? error.message : error);
    return undefined;
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsedBody = ChatRequestSchema.safeParse(body);
    if (!parsedBody.success) {
      return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
    }
    const { message, history, mode = 'auto', contextId = null, stream = false } = parsedBody.data;

    const parsedContextId = parseContextIdString(contextId);
    if (contextId && !parsedContextId) {
      return NextResponse.json({ error: 'ContextId invalide' }, { status: 400 });
    }

    if (!message) {
      return NextResponse.json({ error: 'Message requis' }, { status: 400 });
    }

    const anthropic = getAnthropicClient({ timeoutMs: MODEL_TIMEOUT_MS });
    if (!anthropic) {
      return NextResponse.json({ message: mockResponse(message) });
    }

    const supabase = await createClient();
    const userId = await getUserId(supabase);

    const { model, role } = pickChatModel(message);
    console.log(`[Chat API] Context: ${contextId || 'global'}, Mode: ${mode}, Model: ${model} (${role})`);

    const executed: ToolExecutionResult[] = [];

    const agentHistory = (history || []).map((m: { role: string; content: string }) => ({
      role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: m.content,
    }));

    // Prompt v2 (CHAT_PROMPT_V2): short base + domain packs + matching tools.
    // Without the flag the original prompt and the full tool list are used.
    let stablePrompt: string;
    let tools: ReturnType<typeof getAgentTools>;
    if (isPromptV2Enabled()) {
      const v2 = buildPromptV2(mode, { message, history: agentHistory, contextId });
      stablePrompt = v2.stablePrompt;
      tools = v2.tools;
      const d = v2.diagnostics;
      console.log(
        `[Chat API] Prompt v2: domains=${d.fallback ? 'all (fallback)' : d.domains.join(',')} ` +
          `prompt=${d.promptChars} chars, tools=${d.toolCount} (${d.toolChars} chars)`
      );
    } else {
      stablePrompt = getSystemPromptWithMode(mode);
      tools = getAgentTools(mode);
    }

    const outcome = await withTimeout(
      runAgent({
        client: anthropic,
        model,
        stablePrompt,
        dynamicPrompt: await getDynamicContextBlock(supabase, contextId),
        tools,
        history: agentHistory,
        message,
        mode,
        runTool: async (id, name, input) => {
          try {
            const res = await executeOneTool(supabase, userId, id, name as ToolName, input);
            executed.push(res);
            return { content: res.result };
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            console.error(`[Chat API] Tool ${name} failed:`, msg);
            return { content: `Erreur : ${msg}`, isError: true };
          }
        },
      }),
      TOTAL_TIMEOUT_MS,
      'Chat agent'
    );

    if (outcome.kind === 'confirm') {
      return NextResponse.json(
        {
          mode,
          tool: outcome.tool,
          toolCallId: outcome.toolCallId,
          args: outcome.args,
          // Only this exact action (plus the card's editable fields) can be confirmed
          confirmToken: issueConfirmToken(outcome.tool, outcome.args, mode, userId),
          requiresConfirmation: true,
          message: `L'action "${outcome.tool}" nécessite une confirmation en mode ${mode.toUpperCase()}.`,
        },
        { status: 403 }
      );
    }

    if (outcome.kind === 'forbidden') {
      return NextResponse.json(
        {
          mode,
          tool: outcome.tool,
          forbidden: true,
          message: `L'action "${outcome.tool}" n'est pas autorisée en mode ${mode.toUpperCase()}.`,
        },
        { status: 403 }
      );
    }

    console.log(`[Chat API] Done: ${outcome.toolCalls} tool call(s), ~$${outcome.costUsd.toFixed(4)}`);

    const workingSteps = executed.map(tr => tr.stepLabel);
    const entitiesCreated = executed.filter(tr => tr.entityCreated).map(tr => tr.entityCreated!);
    const tabsToOpen = executed.filter(tr => tr.tabToOpen).map(tr => tr.tabToOpen!);
    const text =
      outcome.text ||
      executed.map(tr => tr.result).join('\n\n') ||
      'Je suis prêt à vous aider. Que souhaitez-vous faire ?';

    if (stream) {
      return createStreamResponse(text, { workingSteps, entitiesCreated, tabsToOpen });
    }

    return NextResponse.json({
      message: text,
      ...(executed.length ? { workingSteps, entitiesCreated, tabsToOpen } : {}),
    });
  } catch (error) {
    console.error('Chat API error:', error);

    let errorMessage = 'Une erreur est survenue. Veuillez réessayer.';
    let status = 500;

    if (error instanceof Anthropic.RateLimitError) {
      errorMessage = 'Trop de requêtes. Veuillez patienter quelques secondes.';
      status = 429;
    } else if (error instanceof Anthropic.AuthenticationError) {
      errorMessage = 'Clé API Anthropic invalide.';
      status = 401;
    } else if (error instanceof Anthropic.APIConnectionTimeoutError) {
      errorMessage = 'L\'assistant met trop de temps à répondre. Veuillez réessayer.';
      status = 504;
    } else if (error instanceof Anthropic.APIConnectionError) {
      errorMessage = 'Problème de connexion. Vérifiez votre réseau et réessayez.';
      status = 503;
    } else if (error instanceof Error && error.message.includes('TIMEOUT')) {
      errorMessage = 'L\'assistant met trop de temps à répondre. Veuillez réessayer.';
      status = 504;
    }

    return NextResponse.json({ error: errorMessage }, { status });
  }
}

// Réponses mock pour le développement sans clé API
function mockResponse(message: string): string {
  const lowerMessage = message.toLowerCase();

  if (lowerMessage.includes('client')) {
    return 'Pour créer un client, j\'ai besoin de son nom et de savoir s\'il s\'agit d\'un particulier ou d\'une entreprise. Quel est le nom du client ?';
  }

  if (lowerMessage.includes('devis')) {
    return 'Pour créer un devis, j\'ai besoin de connaître le client et les prestations à facturer. Pour quel client souhaitez-vous créer ce devis ?';
  }

  if (lowerMessage.includes('facture')) {
    return 'Pour créer une facture, j\'ai besoin de connaître le client et les prestations. Souhaitez-vous créer une facture à partir d\'un devis existant ou une nouvelle facture ?';
  }

  if (lowerMessage.includes('envoyer') || lowerMessage.includes('email')) {
    return 'Pour envoyer un document par email, précisez le numéro du devis ou de la facture. Je vous demanderai confirmation avant l\'envoi.';
  }

  if (lowerMessage.includes('payé') || lowerMessage.includes('payer')) {
    return 'Quelle facture souhaitez-vous marquer comme payée ? Donnez-moi le numéro de facture.';
  }

  if (lowerMessage.includes('convertir')) {
    return 'Quel devis souhaitez-vous convertir en facture ? Donnez-moi le numéro du devis.';
  }

  if (lowerMessage.includes('liste') || lowerMessage.includes('lister') || lowerMessage.includes('voir')) {
    return 'Que souhaitez-vous voir ? Je peux vous montrer la liste des clients, des devis, ou des factures.';
  }

  return 'Je suis Verifolio, votre assistant facturation. Je peux vous aider à :\n• Créer et gérer des clients\n• Créer des devis\n• Créer des factures\n• Convertir des devis en factures\n• Envoyer des documents par email\n• Marquer des factures comme payées\n• Consulter vos statistiques financières\n\nQue souhaitez-vous faire ?';
}
