import { describe, it, expect } from 'vitest';
import { toolDefinitions } from '@/lib/llm/tools';
import { READ_ONLY_TOOLS, SAFE_WRITE_TOOLS, CRITICAL_TOOLS, getToolPermission } from '@/lib/chat/modes';
import { getAgentTools } from '@/lib/llm/claude/agent';

const ALL = toolDefinitions.map((t) => t.function.name);
const lists = { READ_ONLY_TOOLS, SAFE_WRITE_TOOLS, CRITICAL_TOOLS };

describe('chat tool permissions', () => {
  it('classifies every tool in exactly one list', () => {
    for (const name of ALL) {
      const found = Object.entries(lists).filter(([, l]) => l.includes(name)).map(([k]) => k);
      expect(found, name).toHaveLength(1);
    }
  });

  it('lists no tool that does not exist', () => {
    for (const [list, names] of Object.entries(lists)) {
      for (const name of names) expect(ALL, `${list}: ${name}`).toContain(name);
    }
  });

  it('never classifies a write as read-only', () => {
    const writeVerb = /^(create|update|delete|remove|send|reply|mark|set|apply|add|link|unlink|convert)_|_(create|update)_page$/;
    for (const name of READ_ONLY_TOOLS) expect(writeVerb.test(name), name).toBe(false);
  });

  it('exposes every read tool, and only those, in PLAN', () => {
    const plan = getAgentTools('plan').map((t) => t.name).sort();
    expect(plan).toEqual([...READ_ONLY_TOOLS].sort());
  });

  it('applies the mode rules', () => {
    expect(getToolPermission('list_deals', 'auto')).toBe('allowed');
    expect(getToolPermission('list_deals', 'demander')).toBe('allowed');
    expect(getToolPermission('list_deals', 'plan')).toBe('allowed');
    expect(getToolPermission('open_tab', 'auto')).toBe('allowed');
    expect(getToolPermission('create_deal', 'auto')).toBe('allowed');
    expect(getToolPermission('create_deal', 'demander')).toBe('confirm');
    expect(getToolPermission('create_deal', 'plan')).toBe('forbidden');
    expect(getToolPermission('create_payment', 'auto')).toBe('confirm');
    expect(getToolPermission('mark_invoice_paid', 'auto')).toBe('confirm');
    expect(getToolPermission('send_email', 'plan')).toBe('forbidden');
  });

  it('asks before closing or cancelling a mission, even in AUTO', () => {
    expect(getToolPermission('update_mission_status', 'auto', { status: 'closed' })).toBe('confirm');
    expect(getToolPermission('update_mission_status', 'auto', { status: 'cancelled' })).toBe('confirm');
    expect(getToolPermission('update_mission_status', 'auto', { status: 'delivered' })).toBe('allowed');
  });
});
