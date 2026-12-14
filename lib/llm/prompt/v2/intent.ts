/**
 * Deterministic router for prompt v2: picks the domains of a request from its
 * words, the recent turns and the entity open in the UI. When nothing matches,
 * every domain is used, so a missed keyword never removes a capability.
 */

export const DOMAINS = [
  'billing',
  'deals',
  'quotes',
  'proposals',
  'briefs',
  'reviews',
  'email',
  'calendar',
  'clients',
  'settings',
  'tasks',
  'report',
  'help',
] as const;

export type Domain = (typeof DOMAINS)[number];

const DOMAIN_PATTERNS: Record<Domain, RegExp> = {
  billing:
    /factur|\bfa\d|impay|pay[ée]|paiement|r[èe]glement|encaiss|virement|ch[èe]que|esp[èe]ce|\bdoi[st]\b|\bdette|retard|relan|\bca\b|chiffre d.affaire|revenu|retenue|tva|avance|rembours|solde|fournisseur|avoir/i,
  deals: /\bdeals?\b|opportunit|pipeline|prospect|gagn[ée]|perdu|mission|livr|cl[ôo]tur|bon de livraison|\bbl\b|t[âa]che/i,
  quotes: /devis|\bdv\d|accept|refus/i,
  proposals: /proposition|\boffre|template de proposition|page de la proposition/i,
  briefs: /\bbrief|questionnaire/i,
  reviews: /\bavis\b|review|t[ée]moignage|recommandation/i,
  email: /e-?mail|\bmail|courriel|envo[iy]|relan|r[ée]pon|bo[îi]te|inbox|message/i,
  calendar: /agenda|calendrier|rendez|\brdv\b|r[ée]union|cr[ée]neau|disponib|\bcall\b|\bappel|planifi/i,
  clients: /client|contact|o[ùu] en est[- ]on avec|situation (de|avec)|point sur|news (de|avec)|soci[ée]t[ée]|entreprise|\bice\b|t[ée]l[ée]phone|adresse|fournisseur/i,
  settings: /param[èe]tre|r[ée]glage|template|mod[èe]le de (pdf|facture|devis|document)|num[ée]rotation|champ personnalis|logo|devise|coordonn[ée]es de (l.entreprise|ma soci)/i,
  tasks: /t[âa]che|todo|to-do|checklist|mod[èe]le de t[âa]ches/i,
  report: /rapport|point du jour|fais le point|r[ée]sum[ée] (du jour|de la semaine|de mon activit)|quoi de neuf|on en est o[ùu]|[çc]a donne quoi|tableau de bord/i,
  help: /\baide\b|aide-moi|comment (tu peux|faire|je|on)|que sais-tu|qu.est-ce que tu (sais|peux)|c.est quoi verifolio|tutoriel|explique|guide-moi/i,
};

const CONTEXT_DOMAINS: Partial<Record<string, Domain[]>> = {
  invoice: ['billing', 'email', 'reviews'],
  quote: ['quotes', 'billing', 'deals', 'email'],
  deal: ['deals', 'quotes', 'proposals', 'briefs'],
  mission: ['deals', 'billing', 'reviews'],
  client: ['clients', 'billing', 'deals'],
  contact: ['clients'],
  proposal: ['proposals'],
  brief: ['briefs'],
  review: ['reviews'],
  settings: ['settings'],
};

/** Domains that always come along with another one */
const IMPLIED: Partial<Record<Domain, Domain[]>> = {
  billing: ['email'],
  quotes: ['email'],
  reviews: ['email'],
  report: ['billing', 'deals', 'quotes'],
};

export interface RouteInput {
  message: string;
  /** Last turns, oldest first: only the last user and assistant turns are read */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  /** "invoice:<uuid>", "dashboard:global"… */
  contextId?: string | null;
}

export interface RouteResult {
  domains: Domain[];
  /** true when no domain was found: every domain (and every tool) is used */
  fallback: boolean;
}

function matchDomains(text: string): Set<Domain> {
  const found = new Set<Domain>();
  for (const d of DOMAINS) if (DOMAIN_PATTERNS[d].test(text)) found.add(d);
  return found;
}

export function detectDomains(input: RouteInput): RouteResult {
  const found = matchDomains(input.message || '');

  // Follow-ups ("oui", "vas-y", "la deuxième") take their domain from the turns before
  const history = input.history || [];
  const lastAssistant = [...history].reverse().find((m) => m.role === 'assistant');
  const lastUser = [...history].reverse().find((m) => m.role === 'user');
  for (const turn of [lastAssistant, lastUser]) {
    if (turn?.content) for (const d of matchDomains(turn.content.slice(0, 1500))) found.add(d);
  }

  const contextType = (input.contextId || '').split(':')[0];
  for (const d of CONTEXT_DOMAINS[contextType] || []) found.add(d);

  if (found.size === 0) return { domains: [...DOMAINS], fallback: true };

  for (const d of [...found]) for (const extra of IMPLIED[d] || []) found.add(extra);
  // Fixed order, so the same set always gives the same prompt (prompt caching)
  return { domains: DOMAINS.filter((d) => found.has(d)), fallback: false };
}
