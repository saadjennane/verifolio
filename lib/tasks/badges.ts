/** Badges (étiquettes) proposés sur les tâches : liste unique pour toute l'app. */
export const AVAILABLE_TASK_BADGES = [
  { name: 'URGENT', variant: 'red' },
  { name: 'IMPORTANT', variant: 'yellow' },
  { name: 'BLOCKED', variant: 'red' },
] as const;

/** Ajoute ou retire un badge d'une tâche. */
export async function toggleTaskBadge(taskId: string, name: string, variant: string, exists: boolean): Promise<void> {
  if (exists) {
    await fetch(`/api/tasks/${taskId}/badges?badge=${encodeURIComponent(name)}`, { method: 'DELETE' });
  } else {
    await fetch(`/api/tasks/${taskId}/badges`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ badge: name, variant }),
    });
  }
}
