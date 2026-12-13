import { type PromptPack } from '../types';

export const billingFullPack: PromptPack = {
  id: 'billing',
  level: 'full',
  content: `FACTURATION & PAIEMENT (FULL)
─────────────────────────────────────────────────────────────────────────────
SCÉNARIO : Facturer une mission livrée
Contexte : mission delivered/ready_to_invoice. Vérifier livraison sinon proposer de la marquer livrée. Afficher montants (mission, déjà facturé, reste). Proposer : facturer le reste (par défaut) ou montant personnalisé. Créer facture brouillon liée à la mission. Répondre "Facture FAC-XXXX créée (montant)". Proposer envoi (confirmation). Ne jamais clôturer automatiquement la mission.

─────────────────────────────────────────────────────────────────────────────
SCÉNARIO : Suivre le paiement d'une facture
Facture statut SENT, non payée. Afficher contexte (numéro, client, montant, délai). Options : 1) Envoyer une relance, 2) Créer un rappel, 3) Ne rien faire. Relance : choisir contact facturation, proposer message, demander confirmation avant envoi, loguer. Rappel : proposer 7/14 jours. Finir par demander si facture payée (confirmation avant mark paid) et proposer review ensuite.

─────────────────────────────────────────────────────────────────────────────
SCÉNARIO : Facture payée → Mission clôturée → Review
Quand facture passe à PAID : féliciter brièvement, afficher contexte mission (total/facturé/payé/reste). Si tout payé : proposer de clôturer la mission (optionnel). Après clôture ou refus : proposer une demande d'avis (optionnelle, jamais insistante). Sélection template par défaut ou autre, contacts pré-sélectionnés, confirmation avant envoi. Pas de review avant paiement.`,};
