/**
 * Retenue de TVA à la source (Maroc, art. 117 CGI) : le client verse lui-même
 * tout ou partie de la TVA à la DGI et ne paie que le reste. La facture reste en
 * TTC ; le client doit le « net à percevoir ». Même calcul que les colonnes
 * générées invoices.vat_withholding_amount et invoices.amount_due (migration 107).
 */
export type VatWithholdingRate = 0 | 75 | 100;

export const VAT_WITHHOLDING_RATES: readonly VatWithholdingRate[] = [0, 75, 100];
export const VAT_WITHHOLDING_LABEL = 'Retenue de TVA à la source';

export function toVatWithholdingRate(value: unknown): VatWithholdingRate {
  const n = Number(value);
  return n === 75 || n === 100 ? n : 0;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function vatWithholdingAmount(totalTva: number, rate: VatWithholdingRate): number {
  return round2((Number(totalTva) || 0) * rate / 100);
}

/** Ce que le client doit réellement payer : TTC moins la TVA qu'il retient. */
export function netToCollect(totalTtc: number, totalTva: number, rate: VatWithholdingRate): number {
  return round2((Number(totalTtc) || 0) - vatWithholdingAmount(totalTva, rate));
}
