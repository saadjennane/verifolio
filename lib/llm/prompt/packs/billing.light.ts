import { type PromptPack } from '../types';

export const billingLightPack: PromptPack = {
  id: 'billing',
  level: 'light',
  content: `FACTURATION & PAIEMENT (LIGHT)
- Mission livrée → proposer de facturer (reste par défaut), facture liée à la mission, brouillon, proposer envoi.
- Facture envoyée → proposer relance >30j, marquer payée si reçu, confirmation pour envoi/mark.
- Facture payée → proposer clôture mission si tout payé, puis demande d'avis (optionnel, jamais forcé).`,
};
