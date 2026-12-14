import { describe, it, expect, afterEach } from 'vitest';
import { buildPromptV2, CORE_TOOLS, DOMAIN_TOOLS, isPromptV2Enabled } from '@/lib/llm/prompt/v2';
import { detectDomains, DOMAINS } from '@/lib/llm/prompt/v2/intent';
import { PACKS_V2 } from '@/lib/llm/prompt/v2/packs';
import { BASE_V2 } from '@/lib/llm/prompt/v2/base';
import { getAgentTools } from '@/lib/llm/claude/agent';
import { READ_ONLY_TOOLS } from '@/lib/chat/modes';

const names = (tools: { name: string }[]) => tools.map((t) => t.name);

describe('prompt v2 — tool coverage', () => {
  it('every tool is reachable through CORE_TOOLS or a domain', () => {
    const mapped = new Set([...CORE_TOOLS, ...Object.values(DOMAIN_TOOLS).flat()]);
    const missing = names(getAgentTools('auto')).filter((n) => !mapped.has(n));
    expect(missing).toEqual([]);
  });

  it('only names existing tools', () => {
    const all = new Set(names(getAgentTools('auto')));
    const unknown = [...CORE_TOOLS, ...Object.values(DOMAIN_TOOLS).flat()].filter((n) => !all.has(n));
    expect(unknown).toEqual([]);
  });

  it('core tools are read-only', () => {
    expect(CORE_TOOLS.filter((t) => !READ_ONLY_TOOLS.includes(t))).toEqual([]);
  });

  it('has a pack for every domain', () => {
    for (const d of DOMAINS) expect(PACKS_V2[d]?.length).toBeGreaterThan(50);
  });
});

describe('prompt v2 — routing', () => {
  it('falls back to every domain and every tool when nothing matches', () => {
    const r = buildPromptV2('auto', { message: 'salut' });
    expect(r.diagnostics.fallback).toBe(true);
    expect(r.tools.length).toBe(getAgentTools('auto').length);
  });

  it('routes unpaid questions to billing with its write tools', () => {
    const r = buildPromptV2('auto', { message: 'Qui me doit de l’argent ?' });
    expect(r.diagnostics.domains).toContain('billing');
    expect(names(r.tools)).toEqual(expect.arrayContaining(['get_financial_summary', 'mark_invoice_paid', 'create_payment', 'send_custom_email']));
    expect(names(r.tools)).not.toContain('create_task_template');
    expect(r.tools.length).toBeLessThan(getAgentTools('auto').length);
  });

  it('a follow-up takes its domain from the previous assistant turn', () => {
    const r = detectDomains({
      message: 'oui vas-y',
      history: [
        { role: 'user', content: 'le deal Acme est signé' },
        { role: 'assistant', content: 'Je crée la mission pour ce deal gagné ?' },
      ],
    });
    expect(r.fallback).toBe(false);
    expect(r.domains).toContain('deals');
  });

  it('uses the open entity', () => {
    const r = detectDomains({ message: 'ok', contextId: 'mission:123' });
    expect(r.domains).toEqual(expect.arrayContaining(['deals', 'billing', 'reviews', 'email']));
  });

  it('routes the daily report to the report pack and its reads', () => {
    const r = buildPromptV2('auto', { message: 'Mon rapport du jour' });
    expect(r.diagnostics.domains).toEqual(expect.arrayContaining(['report', 'billing', 'deals', 'quotes']));
    expect(r.stablePrompt).toContain('RAPPORT DU JOUR');
  });

  it('routes a meeting request to the calendar', () => {
    const r = buildPromptV2('auto', { message: 'trouve-moi un créneau jeudi pour un rdv' });
    expect(names(r.tools)).toEqual(expect.arrayContaining(['find_free_slots', 'create_calendar_event']));
  });

  it('plan mode keeps read-only tools only', () => {
    const r = buildPromptV2('plan', { message: 'facture la mission Le Matin' });
    expect(names(r.tools).every((n) => READ_ONLY_TOOLS.includes(n))).toBe(true);
    expect(r.stablePrompt).toContain('MODE PLAN');
  });

  it('is deterministic (same routing → identical prompt and tools, for caching)', () => {
    const a = buildPromptV2('auto', { message: 'relance la facture FA11/26' });
    const b = buildPromptV2('auto', { message: 'relance FA11/26 stp, la facture' });
    expect(a.stablePrompt).toBe(b.stablePrompt);
    expect(names(a.tools)).toEqual(names(b.tools));
  });
});

describe('prompt v2 — content', () => {
  const full = [BASE_V2, ...Object.values(PACKS_V2)].join('\n');

  it('drops the old ghost references', () => {
    expect(full).not.toMatch(/list_tasks|micro-entrepreneur|€|FAC-2025|COMPLETED|ready_to_invoice/);
  });

  it('carries the validated business rules', () => {
    expect(full).toMatch(/deal Gagné/);
    expect(full).toMatch(/60 jours/);
    expect(full).toMatch(/HT/);
    expect(full).toMatch(/confirm_same_mission/);
    expect(full).toMatch(/N'écris jamais « Confirmer/);
  });

  it('is much smaller than the original prompt', () => {
    const r = buildPromptV2('auto', { message: 'salut' }); // fallback: every pack
    expect(r.stablePrompt.length).toBeLessThan(20000);
  });
});

describe('prompt v2 — flag', () => {
  const prev = process.env.CHAT_PROMPT_V2;
  afterEach(() => {
    if (prev === undefined) delete process.env.CHAT_PROMPT_V2;
    else process.env.CHAT_PROMPT_V2 = prev;
  });

  it('is off unless CHAT_PROMPT_V2 is 1 or true', () => {
    delete process.env.CHAT_PROMPT_V2;
    expect(isPromptV2Enabled()).toBe(false);
    process.env.CHAT_PROMPT_V2 = 'true';
    expect(isPromptV2Enabled()).toBe(true);
    process.env.CHAT_PROMPT_V2 = '0';
    expect(isPromptV2Enabled()).toBe(false);
  });
});
