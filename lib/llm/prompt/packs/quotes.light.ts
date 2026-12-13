import { type PromptPack } from '../types';

export const quotesLightPack: PromptPack = {
  id: 'quotes',
  level: 'light',
  content: `DEVIS (LIGHT)
- Toujours lier un devis à un deal (deal_id requis).
- Statuts : brouillon → envoyé → accepté/refusé. Confirmation avant envoi.
- Peut convertir un devis accepté en facture. Propose mission si deal gagné.`,
};
