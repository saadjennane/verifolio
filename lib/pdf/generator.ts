import puppeteer from 'puppeteer';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildRenderContext } from '@/lib/render/buildRenderContext';
import { renderDocumentHtml } from './renderDocumentHtml';
import { FROZEN_TEMPLATE_CONFIG } from './frozenTemplate';

interface GeneratePDFOptions {
  supabase: SupabaseClient;
  /** Owner of the document (company, custom fields and payments are read for this user) */
  userId: string;
  type: 'quote' | 'invoice';
  documentId: string;
}

/**
 * Render a quote/invoice with the frozen template, exactly as the in-app preview.
 * Returns null when the document cannot be loaded.
 */
export async function renderFrozenDocumentHtml({
  supabase,
  userId,
  type,
  documentId,
}: GeneratePDFOptions): Promise<string | null> {
  const context = await buildRenderContext(supabase, userId, { entityType: type, entityId: documentId });
  if (!context.document) return null;
  return renderDocumentHtml(context, FROZEN_TEMPLATE_CONFIG);
}

/** Convert a full HTML page (A4, margins included in the layout) to a PDF buffer. */
export async function htmlToPdf(html: string): Promise<Buffer> {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      // The template draws its own A4 page with margins
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

/** Quote/invoice PDF with the frozen template (download, public link, e-mail attachment). */
export async function generatePDF(options: GeneratePDFOptions): Promise<Buffer> {
  const html = await renderFrozenDocumentHtml(options);
  if (!html) {
    throw new Error(`Document introuvable (${options.type} ${options.documentId})`);
  }
  return htmlToPdf(html);
}
