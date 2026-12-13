import { type PromptPack } from '../types';

export const reportsLightPack: PromptPack = {
  id: 'reports',
  level: 'light',
  content: `RAPPORT DU JOUR (LIGHT)
- Avant d'écrire le rapport, appeler uniquement des tools read-only (finances, factures impayées/retard, devis en attente, tasks, paramètres devise).
- Format court (120-220 mots), sections fixes : CA du mois, factures impayées/en retard, devis en attente, top 3 actions, suggestion IA, finir par “Tu veux que je te prépare l'exécution de ces actions ?”.`,
};
