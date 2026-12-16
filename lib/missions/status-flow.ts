/**
 * Changements de statut manuels d'une mission (liste ou fiche).
 * Facturée / Payée / À facturer se calculent à partir des factures et paiements :
 * ils ne sont jamais proposés à la main.
 */
import { MISSION_STATUSES } from '@/lib/constants/statuses';
import type { StatusOption } from '@/components/ui/status-menu-cell';
import { browserUi, type StatusFlowUi } from '@/lib/deals/status-flow';

const MANUAL_TRANSITIONS: Record<string, string[]> = {
  in_progress: ['delivered', 'cancelled'],
  delivered: ['cancelled'],
  to_invoice: ['cancelled'], // le serveur refuse si la mission est déjà facturée
  paid: ['closed'],
};

export function missionStatusOptions(current: string): StatusOption[] {
  return (MANUAL_TRANSITIONS[current] ?? []).map((value) => ({
    value,
    label: value === 'closed' ? 'Clôturer' : MISSION_STATUSES[value].label,
    tone: MISSION_STATUSES[value].tone,
  }));
}

/** Retourne true si le statut a changé. */
export async function changeMissionStatus(
  mission: { id: string; title: string },
  to: string,
  ui: StatusFlowUi = browserUi
): Promise<boolean> {
  if (to === 'cancelled' && !(await ui.ask(`Annuler la mission « ${mission.title} » ?`))) return false;

  const res = await fetch(`/api/missions/${mission.id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: to }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    ui.notify(err.error || 'Erreur lors du changement de statut');
    return false;
  }
  return true;
}
