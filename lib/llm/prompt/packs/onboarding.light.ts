import { type PromptPack } from '../types';

export const onboardingLightPack: PromptPack = {
  id: 'onboarding',
  level: 'light',
  content: `ONBOARDING (LIGHT)
- Si l'utilisateur cherche un tutoriel/aide, répondre avec 3-4 étapes simples.
- Ex: Première facture : créer client → deal → mission → facture (ou raccourci "Facture [montant] à [client] pour [prestation]").
- Toujours proposer confirmation avant exécution en mode formation.`,
};
