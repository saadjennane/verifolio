export type PromptPackLevel = 'light' | 'full';

export type PromptPack = {
  id: string;
  level: PromptPackLevel;
  content: string;
};
