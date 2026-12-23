import type { RenderContext } from '@/lib/render/buildRenderContext';
import type { PresetColors } from './types';
import {
  getCurrency,
  escapeHtml,
  formatCurrency,
  formatNumber,
  formatDateLong,
  numberToWords,
  getFontStack,
  hexToRgba,
  getClientIce,
  wrapDocument,
  getResetStyles,
  getZoneInteractiveStyles,
  getPrintStyles,
  type CurrencyConfig,
} from './shared';

/**
 * Reference layout - modelled on the user's historical invoice:
 * - Logo top-left (it carries the company name); the name only without a logo
 * - Date / number / BC on the left, client (name + ICE) on the right
 * - Coloured table header: Désignation | Prix HT | TVA | Total TTC
 * - Totals table on the left, amount due + amount in words on the right
 * - Optional rows (Remise, Montant payé) only when they have a value
 * - RIB + cachet, then a one-line legal footer
 */
export function renderReference(context: RenderContext, colors: PresetColors): string {
  const { entityType, document } = context;
  const isQuote = entityType === 'quote';
  const docLabel = isQuote ? 'Devis' : 'Facture';
  const currency = getCurrency(context);

  const content = `
    <div class="document">
      <div class="document-content">
        ${renderHeader(context)}
        <div class="gap"></div>
        <div class="meta-row">
          ${renderDocInfo(context, docLabel)}
          ${renderClient(context)}
        </div>
        <div class="gap"></div>
        ${renderItems(context, currency)}
        <div class="gap"></div>
        <div class="totals-row">
          ${renderTotals(context, currency)}
          ${renderAmountDue(context, currency)}
        </div>
        ${renderNotes(context)}
        <div class="gap gap-last"></div>
        <div class="bottom-row">
          ${renderBank(context)}
          ${renderSignature()}
        </div>
      </div>
      ${renderFooter(context)}
    </div>
  `;

  return wrapDocument(`${docLabel} ${document?.numero || ''}`, getStyles(colors), content);
}

// ============================================================================
// Header
// ============================================================================

function renderHeader(context: RenderContext): string {
  const { company } = context;
  const name = company?.display_name || '';
  const logo = company?.logo_url
    ? `<img class="logo" src="${escapeHtml(company.logo_url)}" alt="${escapeHtml(name)}" />`
    : '';

  return `
    <div class="zone zone-header" data-zone="header">
      ${logo}
      ${name && !logo ? `<div class="company-name company-name-large">${escapeHtml(name)}</div>` : ''}
    </div>
  `;
}

// ============================================================================
// Document info (left) and client (right)
// ============================================================================

function renderDocInfo(context: RenderContext, docLabel: string): string {
  const { document, entityType } = context;
  if (!document) return '';

  const rows: string[] = [
    `<div class="meta-date"><span class="meta-label">Date :</span> ${escapeHtml(formatDateLong(document.date))}</div>`,
    `<div><span class="meta-label">${docLabel} n° :</span> ${escapeHtml(document.numero)}</div>`,
  ];
  if (document.bc_number) {
    rows.push(`<div><span class="meta-label">BC :</span> ${escapeHtml(document.bc_number)}</div>`);
  }
  // Invoices: the due date can be hidden in the editor settings (company-wide)
  const showDue = entityType === 'quote' || context.company?.template_show_doc_info_due_date !== false;
  if (document.date_echeance && showDue) {
    const label = entityType === 'quote' ? 'Valable jusqu’au' : 'Échéance';
    rows.push(`<div><span class="meta-label">${label} :</span> ${escapeHtml(formatDateLong(document.date_echeance))}</div>`);
  }

  return `<div class="zone zone-doc-info" data-zone="doc_info">${rows.join('')}</div>`;
}

function renderClient(context: RenderContext): string {
  const { client } = context;
  if (!client) {
    return `<div class="zone zone-client" data-zone="client"><div class="client-empty">Client non défini</div></div>`;
  }
  const ice = getClientIce(context);
  // Name + ICE by default; address, e-mail and phone only when switched on in
  // the editor settings (company-wide, companies.template_show_client_*)
  const company = context.company;
  const address = company?.template_show_client_address === true ? (client.address || '').trim() : '';
  const contact = [
    company?.template_show_client_phone === true ? client.phone : '',
    company?.template_show_client_email === true ? client.email : '',
  ].map(v => (v || '').trim()).filter(Boolean);
  return `
    <div class="zone zone-client" data-zone="client">
      <div class="client-name"><span class="meta-label">Client :</span> ${escapeHtml(client.nom)}</div>
      ${address ? `<div class="client-ice">${escapeHtml(address).replace(/\n/g, '<br>')}</div>` : ''}
      ${contact.length ? `<div class="client-ice">${contact.map(escapeHtml).join(' · ')}</div>` : ''}
      ${ice ? `<div class="client-ice">ICE : ${escapeHtml(ice)}</div>` : ''}
    </div>
  `;
}

// ============================================================================
// Items
// ============================================================================

function renderItems(context: RenderContext, currency: CurrencyConfig): string {
  const { lineItems } = context;
  if (lineItems.length === 0) {
    return `<div class="zone zone-items" data-zone="items"><div class="items-empty">Aucune ligne</div></div>`;
  }

  // Two layouts, like the historical documents:
  // - simple (invoice FA008/26): Désignation | Prix HT | TVA | Total TTC
  // - detailed (quote DE015/25), as soon as a line has a unit or a quantity ≠ 1:
  //   Désignation | [Unité] | Qté | P.U. HT | Total HT, TVA column only if rates differ
  const showUnit = lineItems.some(i => !!i.unit);
  const detailed = showUnit || lineItems.some(i => i.quantity !== 1);
  const mixedVat = new Set(lineItems.map(i => i.tva_rate || 0)).size > 1;

  const head = detailed
    ? [
        '<th class="c-desc">Désignation</th>',
        showUnit ? '<th>Unité</th>' : '',
        '<th>Qté</th><th>P.U. HT</th><th>Total HT</th>',
        mixedVat ? '<th>TVA</th>' : '',
      ].join('')
    : '<th class="c-desc">Désignation</th><th>Prix HT</th><th>TVA</th><th>Total TTC</th>';

  const rows = lineItems.map(item => {
    const ht = item.total_ht || item.quantity * item.unit_price;
    const vat = `<td class="nw">${formatNumber(item.tva_rate || 0)} %</td>`;
    const desc = `<td class="c-desc">${escapeHtml(item.description || '').replace(/\n/g, '<br>')}</td>`;
    if (detailed) {
      return `<tr>${desc}${showUnit ? `<td>${escapeHtml(item.unit || '')}</td>` : ''}<td>${formatNumber(item.quantity)}</td><td class="num">${formatCurrency(item.unit_price, currency)}</td><td class="num">${formatCurrency(ht, currency)}</td>${mixedVat ? vat : ''}</tr>`;
    }
    const ttc = ht * (1 + (item.tva_rate || 0) / 100);
    return `<tr>${desc}<td class="num">${formatCurrency(ht, currency)}</td>${vat}<td class="num">${formatCurrency(ttc, currency)}</td></tr>`;
  });

  return `
    <div class="zone zone-items" data-zone="items">
      <table class="items${detailed ? ' detailed' : ''}"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>
    </div>
  `;
}

// ============================================================================
// Totals (left) and amount due (right)
// ============================================================================

function amounts(context: RenderContext) {
  const doc = context.document!;
  const discount = doc.discount && doc.discount > 0 ? doc.discount : 0;
  const paid = doc.amount_paid && doc.amount_paid > 0 ? doc.amount_paid : 0;
  return { doc, discount, paid, due: Math.max(0, doc.total_ttc - paid) };
}

function renderTotals(context: RenderContext, currency: CurrencyConfig): string {
  if (!context.document) return '';
  const { doc, discount, paid, due } = amounts(context);
  const f = (n: number) => formatCurrency(n, currency);

  const rows: string[] = [];
  if (discount) {
    // total_ht is net of discount; show the gross amount first
    rows.push(row('Total HT', f(doc.total_ht + discount)));
    rows.push(row('Remise', `− ${f(discount)}`));
    rows.push(row('Total net HT', f(doc.total_ht)));
  } else {
    rows.push(row('Total HT', f(doc.total_ht)));
  }
  rows.push(row('TVA', f(doc.total_tva)));
  rows.push(row('Montant total TTC', f(doc.total_ttc), 'strong'));
  if (paid) {
    rows.push(row('Montant payé', `− ${f(paid)}`));
    rows.push(row('Montant total dû', f(due), 'due'));
  }

  return `<div class="zone zone-totals" data-zone="totals"><table class="totals">${rows.join('')}</table></div>`;
}

function row(label: string, value: string, cls = ''): string {
  return `<tr class="${cls}"><td>${label}</td><td class="num">${value}</td></tr>`;
}

function renderAmountDue(context: RenderContext, currency: CurrencyConfig): string {
  if (!context.document) return '';
  const { due, paid } = amounts(context);
  const isQuote = context.entityType === 'quote';
  const label = isQuote ? 'Montant total du devis' : paid ? 'Reste à payer' : 'Montant total dû';
  const sentence = isQuote
    ? 'Arrêté le présent devis à la somme de'
    : 'Arrêtée la présente facture à la somme de';
  const words = currency.supportsLetters ? numberToWords(due, currency.code) : '';

  return `
    <div class="zone zone-total-due" data-zone="total_due">
      <div class="due-card">
        <div class="due-label">${label}</div>
        <div class="due-amount">${formatCurrency(due, currency)}</div>
        ${words ? `<div class="due-words">${sentence} : <strong>${escapeHtml(words.toUpperCase())}${isQuote || !paid ? ' TTC' : ''}</strong></div>` : ''}
      </div>
    </div>
  `;
}

// ============================================================================
// Notes, bank details, signature
// ============================================================================

function renderNotes(context: RenderContext): string {
  const notes = context.document?.notes?.trim();
  if (!notes) return '';
  return `<div class="zone zone-notes" data-zone="notes"><div class="block-title">Notes</div><div class="notes">${escapeHtml(notes).replace(/\n/g, '<br>')}</div></div>`;
}

const BANK_KEYWORDS = ['iban', 'bic', 'banque', 'bank', 'titulaire', 'rib', 'swift'];

// One line per field, in the order of the historical invoice:
// IBAN / RIB, then BIC - SWIFT, then bank name (and holder if any)
const BANK_ORDER = [['iban', 'rib'], ['bic', 'swift'], ['banque', 'bank'], ['titulaire']];

function renderBank(context: RenderContext): string {
  const { fields, fieldDefinitions } = context;
  const rank = (key: string) => {
    const k = key.toLowerCase();
    const i = BANK_ORDER.findIndex(group => group.some(kw => k.includes(kw)));
    return i === -1 ? 99 : i;
  };
  const lines = Object.entries(fields.company)
    .filter(([key, value]) => value && rank(key) < 99)
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([key, value]) => {
      const label = fieldDefinitions.company[key]?.label || key;
      return `<div>${escapeHtml(label)} : ${escapeHtml(value)}</div>`;
    });
  if (lines.length === 0) return '<div></div>';
  return `<div class="zone zone-payment" data-zone="payment"><div class="block-title">Détails bancaires</div>${lines.join('')}</div>`;
}

function renderSignature(): string {
  return `<div class="zone zone-signature" data-zone="signature"><div class="block-title">Cachet et signature</div></div>`;
}

// ============================================================================
// Footer: "Company - address" / "ICE : … - RC : … - email"
// ============================================================================

const LEGAL_ORDER = ['ice', 'if', 'rc', 'patente', 'cnss', 'capital'];

function renderFooter(context: RenderContext): string {
  const { company, fields, fieldDefinitions } = context;
  if (!company) return '';

  const address = (company.address || '').replace(/\s*\n\s*/g, ' - ');
  const legal: string[] = [];
  const entries = Object.entries(fields.company).filter(
    ([key, value]) => value && !BANK_KEYWORDS.some(kw => key.toLowerCase().includes(kw))
  );
  const rank = (key: string) => {
    const i = LEGAL_ORDER.findIndex(k => key.toLowerCase() === k || key.toLowerCase().startsWith(k + '_'));
    return i === -1 ? 99 : i;
  };
  entries
    .filter(([key]) => rank(key) < 99)
    .sort(([a], [b]) => rank(a) - rank(b))
    .forEach(([key, value]) => {
      const label = fieldDefinitions.company[key]?.label || key.toUpperCase();
      legal.push(`${label} : ${value}`);
    });
  if (company.email) legal.push(company.email);
  if (company.phone) legal.push(company.phone);

  return `
    <div class="zone zone-footer" data-zone="footer">
      <div><strong>${escapeHtml(company.display_name || '')}</strong>${address ? ` - ${escapeHtml(address)}` : ''}</div>
      ${legal.length ? `<div>${escapeHtml(legal.join(' - '))}</div>` : ''}
    </div>
  `;
}

// ============================================================================
// Styles
// ============================================================================

function getStyles(colors: PresetColors): string {
  const { accentColor, fontFamily } = colors;
  const accent = accentColor || '#2e75b6';
  const tint = hexToRgba(accent, 0.07);
  const tintStrong = hexToRgba(accent, 0.14);

  return `
    ${getResetStyles()}

    body { font-family: ${getFontStack(fontFamily)}; font-size: 10pt; line-height: 1.5; color: #1f2937; background: #fff; }

    .document { width: 210mm; min-height: 297mm; margin: 0 auto; padding: 14mm 18mm 12mm; box-sizing: border-box; display: flex; flex-direction: column; background: #fff; }
    /* Free space on a short document is shared between the blocks (.gap, capped),
       the rest goes above the bank/signature row, so nothing piles up at the top. */
    .document-content { flex: 1 1 auto; display: flex; flex-direction: column; }
    .gap { flex: 1 1 0; min-height: 0; max-height: 16mm; }
    .gap-last { max-height: 22mm; }

    ${getZoneInteractiveStyles()}

    .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .nw { white-space: nowrap; }

    /* Header */
    .zone-header { margin-bottom: 8mm; }
    .logo { display: block; max-height: 20mm; max-width: 80mm; object-fit: contain; margin-bottom: 5mm; }
    .company-name { font-size: 15pt; font-weight: 700; color: ${accent}; }
    .company-name-large { font-size: 24pt; font-weight: 300; letter-spacing: 0.5px; }

    /* Meta */
    .meta-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 12mm; margin-bottom: 9mm; font-size: 10.5pt; line-height: 1.75; }
    .meta-label { font-weight: 600; color: ${accent}; }
    .meta-date { font-weight: 700; }
    .zone-client { text-align: right; }
    .client-name { font-weight: 700; font-size: 11pt; }
    .client-empty { color: #9ca3af; font-style: italic; }

    /* Items */
    .zone-items { margin-bottom: 9mm; }
    table.items { width: 100%; border-collapse: collapse; }
    table.items th { background: ${accent}; color: #fff; font-weight: 700; font-size: 9.5pt; padding: 9px 12px; text-align: center; }
    table.items th.c-desc { text-align: center; }
    table.items td { padding: 13px 12px; border: 1px solid #e3e7ee; text-align: center; vertical-align: middle; }
    table.items td.c-desc { text-align: left; width: 42%; line-height: 1.55; }
    table.items.detailed td.c-desc { width: 50%; }
    table.items.detailed td { padding: 11px 10px; }
    table.items tbody tr:nth-child(even) td { background: ${tint}; }
    .items-empty { color: #9ca3af; font-style: italic; text-align: center; padding: 20px; }

    /* Totals */
    .totals-row { display: flex; justify-content: space-between; align-items: stretch; gap: 10mm; margin-bottom: 9mm; }
    .zone-totals { flex: 0 0 44%; }
    table.totals { width: 100%; border-collapse: collapse; }
    table.totals td { padding: 8px 12px; border-bottom: 1px solid #e3e7ee; }
    table.totals td:first-child { color: #4b5563; }
    table.totals tr.strong td { background: ${tintStrong}; font-weight: 700; color: #111827; font-size: 10.5pt; border-bottom: 0; }
    table.totals tr.due td { font-weight: 700; color: ${accent}; }

    .zone-total-due { flex: 1 1 auto; display: flex; }
    .due-card { flex: 1; background: ${tint}; border-radius: 6px; padding: 18px 22px; display: flex; flex-direction: column; justify-content: center; }
    .due-label { font-size: 9pt; font-weight: 600; color: #4b5563; text-transform: uppercase; letter-spacing: 0.4px; }
    .due-amount { font-size: 22pt; font-weight: 800; color: ${accent}; margin: 4px 0 10px; white-space: nowrap; }
    .due-words { font-size: 9.5pt; color: #374151; line-height: 1.5; }
    .due-words strong { color: #111827; }

    /* Notes */
    .zone-notes { margin-bottom: 8mm; }
    .notes { font-size: 9.5pt; color: #4b5563; }

    /* Bank + signature */
    .block-title { font-size: 9pt; font-weight: 700; color: ${accent}; margin-bottom: 6px; }
    .bottom-row { display: flex; justify-content: space-between; gap: 12mm; margin: auto 0 8mm; }
    .zone-payment { font-size: 9.5pt; line-height: 1.7; }
    /* Label only; the empty space below is left for the stamp */
    .zone-signature { flex: 0 0 62mm; min-height: 30mm; text-align: right; }

    /* Footer */
    .zone-footer { border-top: 2px solid ${accent}; padding-top: 10px; text-align: center; font-size: 8.5pt; line-height: 1.6; color: #4b5563; }
    .zone-footer strong { color: #111827; }

    ${getPrintStyles()}
  `;
}
