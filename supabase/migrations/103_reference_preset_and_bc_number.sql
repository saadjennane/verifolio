-- ============================================================================
-- Migration 103: "reference" document preset + purchase order (BC) number
-- ============================================================================

-- Allow the new "reference" layout (modelled on the historical invoice)
ALTER TABLE companies DROP CONSTRAINT IF EXISTS companies_template_preset_id_check;
ALTER TABLE companies ADD CONSTRAINT companies_template_preset_id_check
  CHECK (template_preset_id IN ('classic', 'modern', 'minimal', 'elegant', 'professional', 'creative', 'reference'));

-- Purchase order number (bon de commande) given by the client, printed only when set
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS bc_number TEXT;
ALTER TABLE quotes   ADD COLUMN IF NOT EXISTS bc_number TEXT;

COMMENT ON COLUMN invoices.bc_number IS 'Client purchase order (BC) number, shown under the invoice number when set';
COMMENT ON COLUMN quotes.bc_number IS 'Client purchase order (BC) number, shown under the quote number when set';

-- Optional unit per line (jour, forfait, séance…), printed only when set
ALTER TABLE quote_line_items   ADD COLUMN IF NOT EXISTS unite TEXT;
ALTER TABLE invoice_line_items ADD COLUMN IF NOT EXISTS unite TEXT;

-- Discount (remise) in HT, printed only when > 0. total_ht stays net of discount.
ALTER TABLE quotes   ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0;
