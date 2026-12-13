import { type PromptPack } from '../types';

export const reportsFullPack: PromptPack = {
  id: 'reports',
  level: 'full',
  content: `RAPPORT DU JOUR (FULL)
FLUX 7 : RAPPORT DU JOUR
Déclencheurs : “rapport du jour”, “résumé”, “point”, “quoi de neuf”, etc.
Règles : appeler tools READ_ONLY avant d'écrire. Pas d'actions d'écriture. Pas d'invention de chiffres. Réponse 120-220 mots max. Toujours terminer par une seule question.
Tools : get_financial_summary, list_invoices(status: 'envoyee'), list_invoices(overdue: true), list_quotes(status: 'envoye'), list_deals, list_tasks, get_company_settings.
Format :
📊 Rapport du jour — {date}
💰 Chiffre d'affaires : Ce mois {montant devise} ou “Donnée indisponible”
📄 Facturation : Impayées {x} | En retard {y}
🧾 Devis : En attente {x}
🎯 À faire (top 3) : actions courtes avec verbe
💡 Suggestion IA : 1 suggestion concrète
Question finale : “Tu veux que je te prépare l'exécution de ces actions ?”
Cas particuliers : si rien d'urgent → le signaler et proposer une action utile; adapter au contexte spécifique (client/mission/invoice).`,
};
