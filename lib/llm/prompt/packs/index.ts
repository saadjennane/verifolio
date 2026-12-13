import { billingLightPack } from './billing.light';
import { billingFullPack } from './billing.full';
import { quotesLightPack } from './quotes.light';
import { quotesFullPack } from './quotes.full';
import { proposalsLightPack } from './proposals.light';
import { proposalsFullPack } from './proposals.full';
import { todosLightPack } from './todos.light';
import { todosFullPack } from './todos.full';
import { reportsLightPack } from './reports.light';
import { reportsFullPack } from './reports.full';
import { onboardingLightPack } from './onboarding.light';
import { onboardingFullPack } from './onboarding.full';
import { generalLightPack } from './general.light';
import { generalFullPack } from './general.full';
import { type PromptPack } from '../types';

export const ALL_PACKS: PromptPack[] = [
  billingLightPack,
  billingFullPack,
  quotesLightPack,
  quotesFullPack,
  proposalsLightPack,
  proposalsFullPack,
  todosLightPack,
  todosFullPack,
  reportsLightPack,
  reportsFullPack,
  onboardingLightPack,
  onboardingFullPack,
  generalLightPack,
  generalFullPack,
];

export function findPack(id: string, level: 'light' | 'full'): PromptPack | undefined {
  return ALL_PACKS.find((p) => p.id === id && p.level === level);
}
