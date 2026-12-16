/**
 * Changement de statut d'un deal depuis l'interface (liste ou fiche).
 * Règle : changement libre (tout statut vers tout autre), chaque changement est
 * journalisé côté serveur. Mêmes questions que sur la fiche :
 *  - Gagné sans devis → avertissement ;
 *  - Envoyé sans proposition ni devis → confirmation ;
 *  - Envoyé → Brouillon passe par back_to_draft (badge « à revoir ») ;
 *  - Gagné sans mission → proposer de créer la mission.
 */
import { DEAL_STATUSES } from '@/lib/constants/statuses';
import { appConfirm, notify } from '@/lib/ui/dialogs';
import type { StatusOption } from '@/components/ui/status-menu-cell';

export interface StatusFlowUi {
  ask: (message: string) => Promise<boolean>;
  notify: (message: string) => void;
}

export const browserUi: StatusFlowUi = {
  ask: (message) => appConfirm(message),
  notify: (message) => notify(message),
};

/** Tous les statuts sauf l'actuel (changement libre). */
export function dealStatusOptions(current: string): StatusOption[] {
  return Object.entries(DEAL_STATUSES)
    .filter(([value]) => value !== current)
    .map(([value, def]) => ({ value, label: def.label, tone: def.tone }));
}

async function checkDocuments(dealId: string, quoteOnly: boolean): Promise<boolean> {
  try {
    const res = await fetch(`/api/deals/${dealId}/check-documents`);
    if (!res.ok) return true;
    const data = await res.json();
    return quoteOnly ? data.hasQuote : data.hasAnyDocument;
  } catch {
    return true;
  }
}

/** Retourne true si le statut a changé. */
export async function changeDealStatus(
  deal: { id: string; status: string; hasMission: boolean },
  to: string,
  ui: StatusFlowUi = browserUi
): Promise<boolean> {
  if (to === deal.status) return false;

  if (to === 'won' && !(await checkDocuments(deal.id, true))) {
    if (!(await ui.ask('Ce deal n’a pas de devis. Le marquer gagné quand même ?'))) return false;
  }
  if (to === 'sent' && !(await checkDocuments(deal.id, false))) {
    if (!(await ui.ask('Souhaitez-vous marquer ce deal comme envoyé même si vous n’avez pas envoyé de proposition ou devis ?'))) return false;
  }

  const body = to === 'draft' && deal.status === 'sent' ? { back_to_draft: true } : { status: to };
  const res = await fetch(`/api/deals/${deal.id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    ui.notify(err.error || 'Erreur lors du changement de statut');
    return false;
  }

  if (to === 'won' && !deal.hasMission) {
    const create = await ui.ask(
      'Deal gagné ! Souhaitez-vous créer une mission pour ce deal ?\n\n' +
        'La mission permettra de suivre la réalisation du projet, de lier des factures et de demander des avis clients.'
    );
    if (create) {
      const mRes = await fetch(`/api/deals/${deal.id}/create-mission`, { method: 'POST' });
      const mData = await mRes.json().catch(() => ({}));
      ui.notify(mRes.ok ? mData.message || 'Mission créée avec succès !' : mData.error || 'Erreur lors de la création de la mission');
    }
  }
  return true;
}
