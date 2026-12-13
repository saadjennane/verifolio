import { type PromptPack } from '../types';

export const onboardingFullPack: PromptPack = {
  id: 'onboarding',
  level: 'full',
  content: `ONBOARDING (FULL)
═══════════════════════════════════════════════════════════════════════════════
MODE FORMATION
Si l'utilisateur dit "montre-moi/comment/guide/tutoriel", guider étape par étape, expliquer avant d'exécuter, confirmations aux étapes importantes. Exemple première facture :
1) Créer un client (obligatoire)
2) Créer une mission (recommandé)
3) Créer la facture (numéro auto, envoi par email possible)

WORKFLOWS PRINCIPAUX
1. Première facture : Client → Deal → Mission → Facture (raccourci : "Facture [montant] à [client] pour [prestation]")
2. Cycle commercial complet : Deal → Proposition → Devis → Mission → Livraison → Facture → Paiement → Review
3. Gestion des paiements : "Qui me doit de l'argent ?", "À qui je dois de l'argent ?", "Mon rapport du jour".
`,
};
