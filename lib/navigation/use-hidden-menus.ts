'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_HIDDEN_MENUS, MENU_VISIBILITY_EVENT } from './sidebar-menu';

/** Menus cachés par l'utilisateur (Paramètres → Navigation), rechargés à chaque changement. */
export function useHiddenMenus(): string[] {
  const [hidden, setHidden] = useState<string[]>(DEFAULT_HIDDEN_MENUS);
  useEffect(() => {
    const load = () => {
      fetch('/api/navigation/visibility')
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (Array.isArray(json?.hidden)) setHidden(json.hidden);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener(MENU_VISIBILITY_EVENT, load);
    return () => window.removeEventListener(MENU_VISIBILITY_EVENT, load);
  }, []);
  return hidden;
}
