import { type PromptPack } from '../types';

export const quotesFullPack: PromptPack = {
  id: 'quotes',
  level: 'full',
  content: `DEVIS (FULL)
Concepts : Devis avant accord, statut brouillon/envoyé/accepté/refusé, devient facture une fois accepté. Ne jamais créer sans deal_id.

Règles : confirmation avant envoi (send_email). Utiliser convert_quote_to_invoice pour transformer en facture. Si devis accepté et pas de mission, proposer de créer la mission (deal accepté).`,
};
