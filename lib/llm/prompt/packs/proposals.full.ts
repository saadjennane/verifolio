import { type PromptPack } from '../types';

export const proposalsFullPack: PromptPack = {
  id: 'proposals',
  level: 'full',
  content: `PROPOSITIONS (FULL)
─────────────────────────────────────────────────────────────────────────────
SCÉNARIO : Créer une proposition depuis un deal
Deal en contexte : utiliser. Sinon demander le deal (ou le créer). Bloquant : client associé. Contacts du client pré-sélectionnés. Choix : template ou page blanche. Créer la proposition liée au deal, statut draft, ouvrir éditeur.

─────────────────────────────────────────────────────────────────────────────
SCÉNARIO : Adapter une proposition existante
Analyser contenu, détecter éléments contextuels (noms, dates, lieux, montants). Pré-remplir avec valeurs du deal/client. Demander uniquement les infos manquantes (une question à la fois). Montrer aperçu des remplacements, confirmation requise avant d'appliquer. Ouvrir l'éditeur pour relecture. Aucun changement silencieux.`,};
