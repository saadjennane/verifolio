'use client';

import { useEffect, useState } from 'react';
import { ListCard } from '@/components/ui/list-kit';
import { HIDEABLE_MENUS, DEFAULT_HIDDEN_MENUS, MENU_VISIBILITY_EVENT } from '@/lib/navigation/sidebar-menu';

function MenuVisibilityCard() {
  const [hidden, setHidden] = useState<string[]>(DEFAULT_HIDDEN_MENUS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/navigation/visibility')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (Array.isArray(json?.hidden)) setHidden(json.hidden);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const toggle = async (key: string) => {
    const visible = hidden.includes(key); // caché → on l'affiche
    setSaving(key);
    setError(null);
    try {
      const res = await fetch('/api/navigation/visibility', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tab_key: key, is_visible: visible }),
      });
      if (!res.ok) throw new Error();
      setHidden((prev) => (visible ? prev.filter((k) => k !== key) : [...prev, key]));
      window.dispatchEvent(new Event(MENU_VISIBILITY_EVENT));
    } catch {
      setError("La modification n'a pas pu être enregistrée.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#0067d6]" />
        <h2 className="text-[15px] font-semibold text-foreground">Menus affichés</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Choisissez les menus visibles dans la barre latérale. Un menu caché garde toutes ses données.
      </p>
      <ListCard className="divide-y divide-border">
        <div className="flex items-center justify-between px-5 py-3">
          <span className="text-sm text-foreground">Dashboard</span>
          <span className="text-xs text-muted-foreground">Toujours affiché</span>
        </div>
        {HIDEABLE_MENUS.map((menu) => {
          const visible = !hidden.includes(menu.key);
          return (
            <div key={menu.key} className="flex items-center justify-between px-5 py-3">
              <span className={`text-sm ${visible ? 'text-foreground' : 'text-muted-foreground'}`}>{menu.title}</span>
              <button
                type="button"
                role="switch"
                aria-checked={visible}
                aria-label={`Afficher ${menu.title}`}
                disabled={!loaded || saving === menu.key}
                onClick={() => toggle(menu.key)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${visible ? 'bg-primary' : 'bg-muted-foreground/30'}`}
              >
                <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${visible ? 'translate-x-4' : 'translate-x-0.5'}`} />
              </button>
            </div>
          );
        })}
      </ListCard>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

export function NavigationSettings() {
  const sectionTitle = (label: string, bar: string) => (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
    </div>
  );

  return (
    <div className="flex flex-col gap-8">
      <MenuVisibilityCard />

      <section className="flex flex-col gap-3">
        {sectionTitle('Réorganiser les onglets', 'bg-[#00a9a5]')}
        <ListCard className="divide-y divide-border">
          <div className="flex items-start gap-3 px-5 py-4">
            <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
              <span className="text-sm font-semibold text-primary">1</span>
            </div>
            <div>
              <h3 className="mb-0.5 text-sm font-medium text-foreground">Ouvrez plusieurs onglets</h3>
              <p className="text-sm text-muted-foreground">
                Cliquez sur "Clients", "Deals", "Missions", etc. dans la sidebar pour ouvrir des onglets
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 px-5 py-4">
            <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
              <span className="text-sm font-semibold text-primary">2</span>
            </div>
            <div>
              <h3 className="mb-0.5 text-sm font-medium text-foreground">Glissez-déposez pour réorganiser</h3>
              <p className="text-sm text-muted-foreground">
                Cliquez et maintenez sur un onglet dans la barre du haut, puis faites-le glisser à gauche ou à droite pour le déplacer
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 px-5 py-4">
            <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
              <span className="text-sm font-semibold text-primary">3</span>
            </div>
            <div>
              <h3 className="mb-0.5 text-sm font-medium text-foreground">L'ordre est sauvegardé automatiquement</h3>
              <p className="text-sm text-muted-foreground">
                Vos préférences sont conservées même après avoir fermé votre navigateur
              </p>
            </div>
          </div>
        </ListCard>

        <div className="rounded-xl border border-[#0067d6]/30 bg-[#0067d6]/10 px-4 py-3">
          <div className="flex items-start gap-2">
            <svg
              className="w-5 h-5 text-[#0067d6] flex-shrink-0 mt-0.5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <div>
              <h4 className="font-semibold text-sm text-foreground mb-1">Astuce</h4>
              <p className="text-sm text-muted-foreground">
                <strong className="text-foreground">Double-clic</strong> sur un élément de la sidebar pour ouvrir un onglet permanent (non-italique).
                Les onglets en italique sont temporaires et seront remplacés lors de votre prochaine navigation.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        {sectionTitle('Raccourcis utiles', 'bg-[#8e4bd0]')}
        <ListCard className="divide-y divide-border">
          <div className="flex items-center justify-between px-5 py-3">
            <span className="text-sm text-foreground">Fermer un onglet</span>
            <div className="flex items-center gap-2">
              <kbd className="rounded-md border border-border bg-muted px-2 py-1 text-xs text-foreground">Clic molette</kbd>
              <span className="text-muted-foreground">ou</span>
              <kbd className="rounded-md border border-border bg-muted px-2 py-1 text-xs text-foreground">Bouton ×</kbd>
            </div>
          </div>

          <div className="flex items-center justify-between px-5 py-3">
            <span className="text-sm text-foreground">Ouvrir un onglet permanent</span>
            <kbd className="rounded-md border border-border bg-muted px-2 py-1 text-xs text-foreground">Double-clic</kbd>
          </div>

          <div className="flex items-center justify-between px-5 py-3">
            <span className="text-sm text-foreground">Réorganiser les onglets</span>
            <kbd className="rounded-md border border-border bg-muted px-2 py-1 text-xs text-foreground">Glisser-déposer</kbd>
          </div>

          <div className="flex items-center justify-between px-5 py-3">
            <span className="text-sm text-foreground">Ouvrir permanent (avec raccourci)</span>
            <div className="flex items-center gap-2">
              <kbd className="rounded-md border border-border bg-muted px-2 py-1 text-xs text-foreground">Ctrl</kbd>
              <span className="text-muted-foreground">+</span>
              <kbd className="rounded-md border border-border bg-muted px-2 py-1 text-xs text-foreground">Clic</kbd>
            </div>
          </div>
        </ListCard>
      </section>
    </div>
  );
}
