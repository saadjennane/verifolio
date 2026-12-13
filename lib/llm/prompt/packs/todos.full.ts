import { type PromptPack } from '../types';

export const todosFullPack: PromptPack = {
  id: 'todos',
  level: 'full',
  content: `TODOS (FULL)
SCÉNARIO : TODOS INTELLIGENTS & ACTIONNABLES
Création via langage naturel : identifier intention (facturer, relancer, préparer, appeler...), entité liée, échéance éventuelle. Format : title, entity_type, entity_id, due_date?, intent.
Interaction : cliquer un todo déclenche le flux métier correspondant (invoice → facturation, follow_up → relance paiement, review → demande d'avis, send → envoi, call → infos contact, other → ouvrir entité). Après action : proposer de marquer DONE/WAITING ou garder OPEN.
Échéances : rappeler le jour J, badge “En retard” si dépassé (rappel unique).
Todos proposés en fin de flux : toujours demander confirmation, jamais créer automatiquement sans validation.`,};
