import type { TemplateConfig } from '@/lib/types/settings';
import { DEFAULT_TEMPLATE_CONFIG } from '@/lib/types/settings';

/**
 * The single, frozen document template used everywhere a quote or invoice is
 * rendered: in-app preview, PDF download, public client link and e-mail attachment.
 * Layout "reference" is modelled on the company's historical invoice (FA008/26).
 */
export const FROZEN_TEMPLATE_CONFIG: TemplateConfig = {
  ...DEFAULT_TEMPLATE_CONFIG,
  presetId: 'reference',
  primaryColor: '#1f2937',
  accentColor: '#2e75b6',
  fontFamily: 'system',
};
