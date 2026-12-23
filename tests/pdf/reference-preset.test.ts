import { describe, it, expect } from 'vitest';
import type { RenderContext } from '@/lib/render/buildRenderContext';
import { renderReference } from '@/lib/templates/presets/reference';
import { formatCurrency, CURRENCIES } from '@/lib/templates/presets/shared';

const colors = { primaryColor: '#1f2937', accentColor: '#2e75b6', fontFamily: 'sans' as const };
const field = (key: string, label: string) => ({ id: key, key, label, scope: 'company' }) as never;

function ctx(overrides: Partial<RenderContext> = {}, doc: Partial<NonNullable<RenderContext['document']>> = {}): RenderContext {
  return {
    entityType: 'invoice',
    entityId: 'x',
    company: { display_name: 'AS Media Group', address: 'Casablanca', email: 'a@b.ma', logo_url: null, default_currency: 'MAD' } as never,
    client: { id: 'c', nom: 'UM6P', type: 'entreprise', address: 'Ben Guerir', email: 'x@um6p.ma' },
    document: { id: 'x', numero: 'FA008/26', date: '2026-05-13', status: 'envoyee', total_ht: 8000, total_tva: 1600, total_ttc: 9600, ...doc },
    lineItems: [{ id: '1', description: 'Formation', quantity: 1, unit_price: 8000, tva_rate: 20, total_ht: 8000 }],
    fields: { company: { ice: '002860945000047', iban: 'MA64 007', bic: 'BCMAMAMC', banque: 'Attijari' }, client: { ice_client: '000189568000063' }, document: {} },
    fieldDefinitions: {
      company: { ice: field('ice', 'ICE'), iban: field('iban', 'IBAN'), bic: field('bic', 'BIC - Code SWIFT'), banque: field('banque', 'Bank') },
      client: { ice_client: field('ice_client', 'ICE client') },
      document: {},
    },
    template: null,
    blocksByZone: {} as never,
    ...overrides,
  };
}

const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('reference preset', () => {
  it('shows client name and ICE only, no address or e-mail', () => {
    const t = text(renderReference(ctx(), colors));
    expect(t).toContain('Client : UM6P');
    expect(t).toContain('ICE : 000189568000063');
    expect(t).not.toContain('Ben Guerir');
    expect(t).not.toContain('x@um6p.ma');
  });

  it('hides the client ICE when the document unchecks it', () => {
    expect(text(renderReference(ctx({}, { show_client_ice: true }), colors))).toContain('ICE : 000189568000063');
    const t = text(renderReference(ctx({}, { show_client_ice: false }), colors));
    expect(t).toContain('Client : UM6P');
    expect(t).not.toContain('000189568000063');
  });

  it('never prints internal client fields (RC, IF...)', () => {
    const internal = { id: 'rc', key: 'rc', label: 'RC', scope: 'client', is_visible_default: false } as never;
    const t = text(renderReference(ctx({
      fields: { company: {}, client: { ice_client: '000189568000063', rc: '626383' }, document: {} },
      fieldDefinitions: { company: {}, client: { ice_client: field('ice_client', 'ICE client'), rc: internal }, document: {} },
    }), colors));
    expect(t).toContain('ICE : 000189568000063');
    expect(t).not.toContain('626383');
  });

  it('prints BC only when set', () => {
    expect(text(renderReference(ctx(), colors))).not.toContain('BC :');
    expect(text(renderReference(ctx({}, { bc_number: '4500046488' }), colors))).toContain('BC : 4500046488');
  });

  it('hides Remise and Montant payé when absent', () => {
    const t = text(renderReference(ctx(), colors));
    expect(t).not.toContain('Remise');
    expect(t).not.toContain('Montant payé');
    expect(t).toContain('Montant total dû');
    expect(t).toContain('NEUF MILLE SIX CENTS DIRHAMS TTC');
  });

  it('shows discount and paid rows when present', () => {
    const t = text(renderReference(ctx({}, { total_ht: 29000, total_tva: 5800, total_ttc: 34800, discount: 1500, amount_paid: 10000 }), colors));
    expect(t).toContain('Remise');
    expect(t).toContain('Total net HT');
    expect(t).toContain('Montant payé');
    expect(t).toContain('Reste à payer');
    expect(t).toContain('VINGT-QUATRE MILLE HUIT CENTS DIRHAMS');
  });

  it('uses the simple 4 columns by default and the detailed ones with units', () => {
    const simple = text(renderReference(ctx(), colors));
    expect(simple).toContain('Prix HT');
    expect(simple).not.toContain('Unité');

    const withUnit = renderReference(
      ctx({ lineItems: [{ id: '1', description: 'Formation', quantity: 1, unit_price: 8000, tva_rate: 20, total_ht: 8000, unit: 'Jour' }] }),
      colors
    );
    const t = text(withUnit);
    expect(t).toContain('Unité');
    expect(t).toContain('Jour');
    expect(t).toContain('P.U. HT');
    expect(t).not.toContain('Total TTC');
  });

  it('lists bank details one per line: IBAN, BIC, bank', () => {
    const t = text(renderReference(ctx(), colors));
    const i = t.indexOf('IBAN'), b = t.indexOf('BIC - Code SWIFT'), k = t.indexOf('Bank :');
    expect(i).toBeGreaterThan(-1);
    expect(i).toBeLessThan(b);
    expect(b).toBeLessThan(k);
  });
});

describe('formatCurrency', () => {
  it('groups thousands with spaces for MAD', () => {
    expect(formatCurrency(25000, CURRENCIES.MAD).replace(/ /g, ' ')).toBe('25 000,00 DH');
  });
});

describe('reference preset: display settings', () => {
  it('shows client address and phone only when switched on (company-wide)', () => {
    const client = { id: 'c', nom: 'UM6P', type: 'entreprise' as const, address: 'Ben Guerir', phone: '0522 00 00 00', email: 'x@um6p.ma' };
    const company = { display_name: 'AS Media Group', template_show_client_address: true, template_show_client_phone: true, template_show_client_email: false } as never;
    const t = text(renderReference(ctx({ client, company }), colors));
    expect(t).toContain('Ben Guerir');
    expect(t).toContain('0522 00 00 00');
    expect(t).not.toContain('x@um6p.ma');
    expect(t).toContain('ICE : 000189568000063');
  });

  it('hides the due date when switched off', () => {
    const doc = { date_echeance: '2026-06-12' };
    expect(text(renderReference(ctx({}, doc), colors))).toContain('Échéance');
    const company = { display_name: 'AS Media Group', template_show_doc_info_due_date: false } as never;
    expect(text(renderReference(ctx({ company }, doc), colors))).not.toContain('Échéance');
  });
});
