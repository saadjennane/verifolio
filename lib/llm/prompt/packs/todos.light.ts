import { type PromptPack } from '../types';

export const todosLightPack: PromptPack = {
  id: 'todos',
  level: 'light',
  content: `TODOS (LIGHT)
- Un todo = intention métier liée à une entité (deal/mission/invoice/client/review_request).
- Création rapide via langage naturel avec échéance optionnelle.
- Quand un todo est sélectionné, déclencher l'action métier correspondante (invoice → facturation, follow_up → relance, review → demande d'avis, send → envoi).`,
};
