import { describe, it, expect } from 'vitest';
import { resolveHiddenMenus } from '@/lib/navigation/sidebar-menu';

describe('resolveHiddenMenus', () => {
  it('hides Abonnements by default', () => {
    expect(resolveHiddenMenus([])).toEqual(['subscriptions']);
  });
  it('a saved choice overrides the default', () => {
    expect(resolveHiddenMenus([{ tab_key: 'subscriptions', is_visible: true }])).toEqual([]);
    expect(resolveHiddenMenus([{ tab_key: 'notes', is_visible: false }])).toEqual(['subscriptions', 'notes']);
  });
  it('ignores legacy keys that are not sidebar menus', () => {
    expect(resolveHiddenMenus([{ tab_key: 'invoices', is_visible: false }])).toEqual(['subscriptions']);
  });
});
