/**
 * Menus de la barre latérale que l'utilisateur peut afficher ou cacher
 * (Paramètres → Navigation). Le Dashboard reste toujours visible.
 * La visibilité est stockée dans user_navigation_preferences (tab_key, is_visible).
 */
export const HIDEABLE_MENUS: { key: string; title: string }[] = [
  { key: 'companies', title: 'Entreprises' },
  { key: 'contacts', title: 'Contacts' },
  { key: 'deals', title: 'Deals' },
  { key: 'missions', title: 'Missions' },
  { key: 'reviews', title: 'Avis' },
  { key: 'documents', title: 'Documents' },
  { key: 'treasury', title: 'Trésorerie' },
  { key: 'subscriptions', title: 'Abonnements' },
  { key: 'todos', title: 'Tâches' },
  { key: 'notes', title: 'Notes' },
];

/** Cachés tant que l'utilisateur ne les a pas réactivés. */
export const DEFAULT_HIDDEN_MENUS = ['subscriptions'];

/** Événement navigateur émis quand la visibilité change, pour rafraîchir la sidebar. */
export const MENU_VISIBILITY_EVENT = 'verifolio:menu-visibility';

/** Liste des menus cachés à partir des lignes enregistrées. */
export function resolveHiddenMenus(rows: { tab_key: string; is_visible: boolean }[]): string[] {
  const saved = new Map(rows.map((r) => [r.tab_key, r.is_visible]));
  return HIDEABLE_MENUS
    .map((m) => m.key)
    .filter((key) => (saved.has(key) ? saved.get(key) === false : DEFAULT_HIDDEN_MENUS.includes(key)));
}
