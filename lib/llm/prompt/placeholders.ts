export const MODE_PLACEHOLDER = '<!--MODE-->';
export const CONTEXT_PLACEHOLDER = '<!--CONTEXT-->';
export const PACKS_PLACEHOLDER = '<!--PACKS-->';

export function assertPlaceholders(template: string): void {
  const missing: string[] = [];
  if (!template.includes(MODE_PLACEHOLDER)) missing.push(MODE_PLACEHOLDER);
  if (!template.includes(CONTEXT_PLACEHOLDER)) missing.push(CONTEXT_PLACEHOLDER);
  if (!template.includes(PACKS_PLACEHOLDER)) missing.push(PACKS_PLACEHOLDER);
  if (missing.length) {
    throw new Error(`Missing placeholder(s) in template: ${missing.join(', ')}`);
  }
}
