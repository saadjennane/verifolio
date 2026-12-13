import { type PromptPack } from '../types';

export const proposalsLightPack: PromptPack = {
  id: 'proposals',
  level: 'light',
  content: `PROPOSITIONS (LIGHT)
- Une proposition est toujours liée à un deal (deal_id). Vérifier le client sinon le demander.
- Départ : template ou page blanche, contacts du client pré-sélectionnés.
- Statut par défaut : draft. Envoi = confirmation (set_proposal_status sent).`,
};
