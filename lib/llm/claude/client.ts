import Anthropic from '@anthropic-ai/sdk';

let cached: Anthropic | null = null;

/**
 * Shared Anthropic client, created on first use. Returns null when no API key
 * is configured (the chat route then answers with a mock reply).
 */
export function getAnthropicClient(opts: { timeoutMs?: number } = {}): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (!cached) {
    cached = new Anthropic({ timeout: opts.timeoutMs ?? 60_000, maxRetries: 2 });
  }
  return cached;
}
