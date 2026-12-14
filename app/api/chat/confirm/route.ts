import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { executeToolCall } from '@/lib/llm/router';
import { ToolResultSchema } from '@/lib/llm/schemas';
import { getToolPermission } from '@/lib/chat/modes';
import { verifyConfirmToken } from '@/lib/chat/confirm-token';
import { toolDefinitions, type ToolName } from '@/lib/llm/tools';

const ConfirmSchema = z.object({
  /** Signed by /api/chat when it proposed the action */
  token: z.string().min(1),
  /** Arguments after the user's edits in the card (only some fields may change) */
  args: z.record(z.string(), z.unknown()).optional(),
});

const KNOWN_TOOLS = new Set(toolDefinitions.map((t) => t.function.name));

/**
 * POST /api/chat/confirm
 * Runs the exact action the user validated in the chat (after an optional edit
 * of the draft), without asking the model again.
 */
export async function POST(request: Request) {
  const parsed = ConfirmSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
  }

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }

  // Tool, mode and fixed arguments come from the signed token, never from the browser
  const verified = verifyConfirmToken(parsed.data.token, userId, parsed.data.args);
  if (!verified.ok) {
    return NextResponse.json({ error: verified.error }, { status: 403 });
  }
  const { tool, args, mode } = verified.action;

  if (!KNOWN_TOOLS.has(tool)) {
    return NextResponse.json({ error: `Action inconnue : ${tool}` }, { status: 400 });
  }
  if (getToolPermission(tool, mode, args) === 'forbidden') {
    return NextResponse.json(
      { error: `L'action "${tool}" n'est pas autorisée en mode ${mode.toUpperCase()}.` },
      { status: 403 }
    );
  }

  try {
    const result = ToolResultSchema.safeParse(
      await executeToolCall(supabase, userId, tool as ToolName, args)
    );
    if (!result.success) {
      return NextResponse.json({ error: `Résultat invalide pour ${tool}` }, { status: 500 });
    }
    return NextResponse.json(
      { success: result.data.success, message: result.data.message },
      { status: result.data.success ? 200 : 422 }
    );
  } catch (error) {
    console.error(`[Chat confirm] ${tool} failed:`, error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erreur serveur' },
      { status: 500 }
    );
  }
}
