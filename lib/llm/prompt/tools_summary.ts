import { toolDefinitions } from '../tools';

type ToolSummary = {
  category: string;
  tools: string[];
};

const CATEGORY_ORDER = [
  'Clients & Contacts',
  'Deals & Propositions',
  'Devis',
  'Factures & Paiements',
  'Missions & Briefs',
  'Reviews',
  'Todos & Rappels',
  'Paramètres',
  'Templates',
  'Autres',
];

function categorize(name: string): string {
  if (/(client|contact)/i.test(name)) return 'Clients & Contacts';
  if (/(deal|proposal)/i.test(name)) return 'Deals & Propositions';
  if (/quote/i.test(name)) return 'Devis';
  if (/(invoice|payment|paid)/i.test(name)) return 'Factures & Paiements';
  if (/(mission|brief)/i.test(name)) return 'Missions & Briefs';
  if (/review/i.test(name)) return 'Reviews';
  if (/(task|todo)/i.test(name)) return 'Todos & Rappels';
  if (/(setting)/i.test(name)) return 'Paramètres';
  if (/(template|block)/i.test(name)) return 'Templates';
  return 'Autres';
}

export function renderToolsSummary(): string {
  const byCategory = new Map<string, Set<string>>();

  for (const def of toolDefinitions) {
    if (def.type !== 'function' || !def.function?.name) continue;
    const name = def.function.name;
    const description = def.function.description || '';
    const short = description.split('. ')[0] || description;
    const label = `${name} — ${short}`.trim();
    const category = categorize(name);
    if (!byCategory.has(category)) byCategory.set(category, new Set());
    byCategory.get(category)!.add(label);
  }

  const summaries: ToolSummary[] = CATEGORY_ORDER.map((cat) => ({
    category: cat,
    tools: Array.from(byCategory.get(cat) || []),
  })).filter((s) => s.tools.length > 0);

  const lines = summaries.flatMap((s) => {
    const header = `• ${s.category}`;
    const tools = s.tools.map((t) => `  - ${t}`);
    return [header, ...tools];
  });

  return [
    '═══════════════════════════════════════════════════════════════════════════════',
    'OUTILS DISPONIBLES (source : tools.ts)',
    '═══════════════════════════════════════════════════════════════════════════════',
    ...lines,
  ].join('\n');
}
