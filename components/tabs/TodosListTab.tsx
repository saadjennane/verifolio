'use client';

import { useEffect, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  GroupToggle,
  ListCard,
  STATUS_TONE_BAR,
  StatusCell,
  TableGroup,
  TitleCell,
  formatShortDate,
  useGroupedView,
} from '@/components/ui/list-kit';
import { TaskContext } from '@/components/tasks/TaskContext';
import { WaitReasonModal } from '@/components/modals/WaitReasonModal';
import { TaskEditModal } from '@/components/modals/TaskEditModal';
import { EntitySelector } from '@/components/tasks/EntitySelector';
import { OwnerSelector } from '@/components/tasks/OwnerSelector';
import { enrichTasksWithRelations } from '@/lib/tasks/client-tasks';
import type { StatusTone } from '@/lib/constants/statuses';
import type { Task, TaskStatus, TaskOwnerScope } from '@/lib/tasks/types';

type ViewMode = 'list' | 'kanban';

/** Statut d'une tâche : libellé et tonalité de couleur */
const TASK_STATUS: Record<TaskStatus, { label: string; tone: StatusTone }> = {
  open: { label: 'À faire', tone: 'sent' },
  en_attente: { label: 'En attente', tone: 'progress' },
  done: { label: 'Terminée', tone: 'done' },
};

/** Groupes de la vue « Par état », dans l'ordre d'affichage */
type TaskGroupKey = 'late' | 'open' | 'en_attente' | 'done';
const TASK_GROUPS: { key: TaskGroupKey; label: string; tone: StatusTone }[] = [
  { key: 'late', label: 'En retard', tone: 'late' },
  { key: 'open', label: 'À faire', tone: 'sent' },
  { key: 'en_attente', label: 'En attente', tone: 'progress' },
  { key: 'done', label: 'Terminées', tone: 'done' },
];

/** Badges proposés (mêmes valeurs que TaskBadgeManager) */
const AVAILABLE_BADGES = [
  { name: 'URGENT', variant: 'red' },
  { name: 'IMPORTANT', variant: 'yellow' },
  { name: 'BLOCKED', variant: 'red' },
] as const;

const ENTITY_LABEL: Record<string, string> = {
  client: 'Client',
  deal: 'Deal',
  mission: 'Mission',
  contact: 'Contact',
  invoice: 'Facture',
};

/** Élément lié à la tâche : nom + précision (type, client, dépendance) */
function linkedEntity(task: Task): { title: string; subtitle?: string } | null {
  const owner =
    task.owner_scope && task.owner_scope !== 'me' && task.owner
      ? `Dépend de ${task.owner_scope === 'client' ? 'client' : 'fournisseur'} · ${task.owner.nom}`
      : null;
  const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ') || undefined;

  if (task.entity_type === 'mission' && task.mission) {
    return { title: task.mission.title, subtitle: join('Mission', task.client?.nom, task.deal?.title, owner) };
  }
  if (task.entity_type === 'deal' && task.deal) {
    return { title: task.deal.title, subtitle: join('Deal', task.client?.nom, owner) };
  }
  if (task.entity_type === 'client' && task.client) {
    return { title: task.client.nom, subtitle: join('Client', owner) };
  }
  if (task.entity_type === 'contact' && task.contact) {
    return {
      title: `${task.contact.prenom} ${task.contact.nom}`.trim(),
      subtitle: join('Contact', task.client?.nom, owner),
    };
  }
  if (task.entity_type) {
    return { title: ENTITY_LABEL[task.entity_type] ?? task.entity_type, subtitle: owner ?? undefined };
  }
  if (owner && task.owner) {
    return { title: task.owner.nom, subtitle: owner };
  }
  return null;
}

async function toggleTaskBadge(taskId: string, name: string, variant: string, exists: boolean) {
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

export function TodosListTab() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'open' | 'en_attente' | 'done'>('open');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDescription, setNewTaskDescription] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [newTaskEntityType, setNewTaskEntityType] = useState<'client' | 'deal' | 'mission' | 'contact' | ''>('');
  const [newTaskEntityId, setNewTaskEntityId] = useState('');
  const [newTaskOwnerScope, setNewTaskOwnerScope] = useState<TaskOwnerScope>('me');
  const [newTaskOwnerEntityId, setNewTaskOwnerEntityId] = useState<string | null>(null);
  const [showNewTaskForm, setShowNewTaskForm] = useState(false);
  const [waitReasonModalOpen, setWaitReasonModalOpen] = useState(false);
  const [waitingTask, setWaitingTask] = useState<{ id: string; reason?: string } | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [grouped, setGrouped] = useGroupedView('tasks-grouped');

  useEffect(() => {
    loadTasks();
  }, [filter, viewMode]);

  async function loadTasks() {
    setLoading(true);
    try {
      const supabase = createClient();

      let query = supabase
        .from('tasks')
        .select(`
          *,
          badges:task_badges(*)
        `)
        .order('created_at', { ascending: false });

      // En mode Kanban, toujours charger toutes les tâches
      if (viewMode === 'list' && filter !== 'all') {
        query = query.eq('status', filter);
      }

      const { data, error } = await query;

      if (error) {
        console.error('Error loading tasks:', error);
      } else {
        // Enrichir les tasks avec les relations hiérarchiques
        const tasksData = data as Task[] || [];
        const enrichedTasks = await enrichTasksWithRelations(tasksData);
        setAllTasks(enrichedTasks);

        // En mode liste, filtrer selon le filtre actif
        if (viewMode === 'list' && filter !== 'all') {
          setTasks(enrichedTasks.filter(t => t.status === filter));
        } else {
          setTasks(enrichedTasks);
        }
      }
    } catch (error) {
      console.error('Error loading tasks:', error);
    } finally {
      setLoading(false);
    }
  }

  async function createTask() {
    if (!newTaskTitle.trim()) return;

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      const taskData: any = {
        title: newTaskTitle.trim(),
        description: newTaskDescription.trim() || null,
        due_date: newTaskDueDate || null,
        status: 'open',
        user_id: user?.id || null,
        owner_scope: newTaskOwnerScope,
        owner_entity_id: newTaskOwnerEntityId,
      };

      // Ajouter le lien vers l'entité si sélectionné
      if (newTaskEntityType && newTaskEntityId) {
        taskData.entity_type = newTaskEntityType;
        taskData.entity_id = newTaskEntityId;
      }

      const { error } = await supabase
        .from('tasks')
        .insert(taskData);

      if (error) throw new Error(error.message);

      // Reset form
      setNewTaskTitle('');
      setNewTaskDescription('');
      setNewTaskDueDate('');
      setNewTaskEntityType('');
      setNewTaskEntityId('');
      setNewTaskOwnerScope('me');
      setNewTaskOwnerEntityId(null);
      setShowNewTaskForm(false);
      await loadTasks();
    } catch (error) {
      console.error('Error creating task:', error);
      alert('Erreur lors de la création de la tâche');
    }
  }

  // Reset owner when entity type changes away from mission
  useEffect(() => {
    if (newTaskEntityType !== 'mission') {
      setNewTaskOwnerScope('me');
      setNewTaskOwnerEntityId(null);
    }
  }, [newTaskEntityType]);

  async function toggleTask(taskId: string, currentStatus: string) {
    try {
      const supabase = createClient();
      const newStatus = currentStatus === 'done' ? 'open' : 'done';
      const updateData: any = { status: newStatus };

      if (newStatus === 'done') {
        updateData.completed_at = new Date().toISOString();
      } else {
        updateData.completed_at = null;
      }

      const { error } = await supabase
        .from('tasks')
        .update(updateData)
        .eq('id', taskId);

      if (error) throw new Error(error.message);

      await loadTasks();
    } catch (error) {
      console.error('Error toggling task:', error);
      alert('Erreur lors de la mise à jour');
    }
  }

  async function changeTaskStatus(taskId: string, newStatus: TaskStatus) {
    try {
      const supabase = createClient();
      const updateData: any = { status: newStatus };

      if (newStatus === 'done') {
        updateData.completed_at = new Date().toISOString();
      } else {
        updateData.completed_at = null;
      }

      // Vider wait_reason si on quitte en_attente
      if (newStatus !== 'en_attente') {
        updateData.wait_reason = null;
      }

      const { error } = await supabase
        .from('tasks')
        .update(updateData)
        .eq('id', taskId);

      if (error) throw new Error(error.message);

      await loadTasks();
    } catch (error) {
      console.error('Error changing task status:', error);
      alert('Erreur lors du changement de statut');
    }
  }

  async function handleSetWaiting(taskId: string, currentReason?: string) {
    setWaitingTask({ id: taskId, reason: currentReason });
    setWaitReasonModalOpen(true);
  }

  async function handleWaitReasonSubmit(reason: string) {
    if (!waitingTask) return;

    try {
      const res = await fetch(`/api/tasks/${waitingTask.id}/wait`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wait_reason: reason }),
      });

      if (!res.ok) {
        throw new Error('Failed to set task to waiting');
      }

      await loadTasks();
      setWaitingTask(null);
    } catch (error) {
      console.error('Error setting task to waiting:', error);
      alert('Erreur lors de la mise en attente');
    }
  }

  async function deleteTask(taskId: string) {
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        throw new Error('Failed to delete task');
      }

      await loadTasks();
    } catch (error) {
      console.error('Error deleting task:', error);
      alert('Erreur lors de la suppression');
    }
  }

  function handleOpenEditModal(task: Task) {
    setEditingTask(task);
    setShowEditModal(true);
  }

  function handleCloseEditModal() {
    setEditingTask(null);
    setShowEditModal(false);
  }

  async function handleSaveTask(updatedTask: Task) {
    await loadTasks();
    handleCloseEditModal();
  }

  function isOverdue(task: Task) {
    if (!task.due_date || task.status === 'done') return false;
    const today = new Date().toISOString().split('T')[0];
    return task.due_date < today;
  }

  // Utiliser allTasks pour les compteurs globaux (toujours à jour)
  const openTasks = allTasks.filter((t) => t.status === 'open');
  const waitingTasks = allTasks.filter((t) => t.status === 'en_attente');
  const doneTasks = allTasks.filter((t) => t.status === 'done');
  const overdueTasks = openTasks.filter((t) => isOverdue(t));


  function groupOf(task: Task): TaskGroupKey {
    if (task.status === 'done') return 'done';
    if (isOverdue(task)) return 'late';
    return task.status === 'en_attente' ? 'en_attente' : 'open';
  }

  async function handleToggleBadge(task: Task, name: string, variant: string) {
    try {
      await toggleTaskBadge(task.id, name, variant, !!task.badges?.some((b) => b.badge === name));
      await loadTasks();
    } catch (error) {
      console.error('Error toggling badge:', error);
    }
  }

  const fieldClass =
    'w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground';
  const labelClass = 'mb-2 block text-sm font-medium text-foreground';

  function renderTable(rows: Task[]) {
    return (
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10" />
            <TableHead>Tâche</TableHead>
            <TableHead className="w-[26%]">Lié à</TableHead>
            <TableHead className="w-32 text-center">Statut</TableHead>
            <TableHead className="w-28 text-right">Échéance</TableHead>
            <TableHead className="w-12" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((task) => {
            const done = task.status === 'done';
            const overdue = isOverdue(task);
            const status = TASK_STATUS[task.status] ?? { label: task.status, tone: 'draft' as StatusTone };
            const linked = linkedEntity(task);
            const subtitle =
              task.status === 'en_attente' && task.wait_reason
                ? `En attente : ${task.wait_reason}`
                : task.description || undefined;
            return (
              <TableRow key={task.id} onClick={() => handleOpenEditModal(task)} className="cursor-pointer">
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    aria-label={done ? 'Rouvrir la tâche' : 'Marquer comme terminée'}
                    checked={done}
                    onCheckedChange={() => toggleTask(task.id, task.status)}
                  />
                </TableCell>
                <TableCell>
                  <div className="flex min-w-0 items-center gap-2">
                    <TitleCell
                      title={
                        done ? <span className="text-muted-foreground line-through">{task.title}</span> : task.title
                      }
                      subtitle={subtitle}
                    />
                    {(task.is_system || (task.badges?.length ?? 0) > 0) && (
                      <div className="flex flex-none items-center gap-1">
                        {task.is_system && <Badge variant="blue">Automatique</Badge>}
                        {task.badges?.map((badge) => (
                          <Badge key={badge.id} variant={badge.variant}>
                            {badge.badge}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  {linked ? (
                    <TitleCell title={linked.title} subtitle={linked.subtitle} />
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEditModal(task);
                      }}
                      className="text-[13px] text-muted-foreground hover:text-foreground"
                    >
                      + Lier à une entité
                    </button>
                  )}
                </TableCell>
                <StatusCell tone={status.tone} label={status.label} />
                <TableCell className="text-right">
                  {task.due_date ? (
                    <span className={overdue ? 'font-medium text-[#d1304a]' : 'text-muted-foreground'}>
                      {formatShortDate(task.due_date)}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEditModal(task);
                      }}
                      className="text-[13px] text-muted-foreground hover:text-foreground"
                    >
                      + Date
                    </button>
                  )}
                </TableCell>
                <TableCell className="px-1 text-right" onClick={(e) => e.stopPropagation()}>
                  <TaskRowMenu
                    task={task}
                    onEdit={() => handleOpenEditModal(task)}
                    onDelete={() => deleteTask(task.id)}
                    onSetWaiting={() =>
                      handleSetWaiting(task.id, task.status === 'en_attente' ? task.wait_reason || undefined : undefined)
                    }
                    onToggleBadge={(name, variant) => handleToggleBadge(task, name, variant)}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  }

  const kanbanColumns: { key: TaskStatus; label: string; tone: StatusTone; rows: Task[]; empty: string }[] = [
    { key: 'open', label: 'Ouvertes', tone: 'sent', rows: openTasks, empty: 'Aucune tâche ouverte' },
    { key: 'en_attente', label: 'En attente', tone: 'progress', rows: waitingTasks, empty: 'Aucune tâche en attente' },
    { key: 'done', label: 'Terminées', tone: 'done', rows: doneTasks, empty: 'Aucune tâche terminée' },
  ];

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Tâches</h1>
            {!loading && (
              <p className="text-sm text-muted-foreground">
                {openTasks.length} ouverte{openTasks.length > 1 ? 's' : ''}
                {waitingTasks.length > 0 && ` · ${waitingTasks.length} en attente`}
                {overdueTasks.length > 0 && (
                  <>
                    {' · '}
                    <span className="font-medium text-[#d1304a]">{overdueTasks.length} en retard</span>
                  </>
                )}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {viewMode === 'list' && (
              <select
                aria-label="Filtrer les tâches"
                value={filter}
                onChange={(e) => setFilter(e.target.value as typeof filter)}
                className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
              >
                <option value="all">Toutes ({allTasks.length})</option>
                <option value="open">Ouvertes ({openTasks.length})</option>
                <option value="en_attente">En attente ({waitingTasks.length})</option>
                <option value="done">Terminées ({doneTasks.length})</option>
              </select>
            )}
            {viewMode === 'list' && <GroupToggle grouped={grouped} onChange={setGrouped} groupedLabel="Par état" />}
            <div role="group" aria-label="Vue" className="inline-flex rounded-lg border border-border bg-muted p-0.5">
              {(['list', 'kanban'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={viewMode === mode}
                  onClick={() => setViewMode(mode)}
                  className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${
                    viewMode === mode ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {mode === 'list' ? 'Liste' : 'Kanban'}
                </button>
              ))}
            </div>
            <Button
              variant={showNewTaskForm ? 'outline' : 'default'}
              onClick={() => setShowNewTaskForm(!showNewTaskForm)}
            >
              {showNewTaskForm ? 'Annuler' : '+ Nouvelle tâche'}
            </Button>
          </div>
        </div>

        {showNewTaskForm && (
          <ListCard className="p-6">
            <h2 className="mb-4 text-[15px] font-semibold text-foreground">Créer une tâche</h2>
            <div className="space-y-4">
              <div>
                <label className={labelClass}>Titre *</label>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Ex: Appeler le client"
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Description / Notes (optionnel)</label>
                <textarea
                  value={newTaskDescription}
                  onChange={(e) => setNewTaskDescription(e.target.value)}
                  placeholder="Détails supplémentaires sur cette tâche..."
                  className={fieldClass}
                  rows={3}
                />
              </div>
              <div>
                <label className={labelClass}>Date d&apos;échéance (optionnel)</label>
                <input
                  type="date"
                  value={newTaskDueDate}
                  onChange={(e) => setNewTaskDueDate(e.target.value)}
                  className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
                />
              </div>
              <EntitySelector
                entityType={newTaskEntityType}
                entityId={newTaskEntityId}
                onEntityTypeChange={setNewTaskEntityType}
                onEntityIdChange={setNewTaskEntityId}
              />
              {/* Sélecteur "Dépend de" - uniquement pour les tâches liées à une mission */}
              {newTaskEntityType === 'mission' && newTaskEntityId && (
                <OwnerSelector
                  missionId={newTaskEntityId}
                  ownerScope={newTaskOwnerScope}
                  ownerEntityId={newTaskOwnerEntityId}
                  onOwnerScopeChange={setNewTaskOwnerScope}
                  onOwnerEntityIdChange={setNewTaskOwnerEntityId}
                />
              )}
              <div className="flex gap-2">
                <Button onClick={createTask}>Créer</Button>
                <Button variant="outline" onClick={() => setShowNewTaskForm(false)}>
                  Annuler
                </Button>
              </div>
            </div>
          </ListCard>
        )}

        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Chargement…</div>
        ) : viewMode === 'kanban' ? (
          /* VUE KANBAN */
          <div className="grid h-[calc(100vh-280px)] grid-cols-3 gap-4">
            {kanbanColumns.map((col) => (
              <div key={col.key} className="flex flex-col rounded-xl border border-border bg-muted/40 p-3">
                <div className="mb-3 flex items-center gap-3 border-b border-border pb-2">
                  <span aria-hidden="true" className={`h-5 w-1 rounded-full ${STATUS_TONE_BAR[col.tone]}`} />
                  <h3 className="text-[15px] font-semibold text-foreground">{col.label}</h3>
                  <span className="text-[13px] text-muted-foreground">{col.rows.length}</span>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto">
                  {col.rows.map((task) => (
                    <KanbanCard
                      key={task.id}
                      task={task}
                      onToggle={() => toggleTask(task.id, task.status)}
                      onEdit={() => handleOpenEditModal(task)}
                      onDelete={() => deleteTask(task.id)}
                      onSetWaiting={
                        col.key === 'done'
                          ? () => {}
                          : () =>
                              handleSetWaiting(task.id, col.key === 'en_attente' ? task.wait_reason || undefined : undefined)
                      }
                      onChangeStatus={changeTaskStatus}
                      isOverdue={col.key === 'done' ? false : isOverdue(task)}
                    />
                  ))}
                  {col.rows.length === 0 && (
                    <p className="py-4 text-center text-sm text-muted-foreground">{col.empty}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : tasks.length === 0 ? (
          /* VUE LISTE - État vide */
          <ListCard className="flex flex-col items-center gap-4 p-8 text-center">
            <p className="text-muted-foreground">
              {filter === 'open' && 'Aucune tâche ouverte'}
              {filter === 'en_attente' && 'Aucune tâche en attente'}
              {filter === 'done' && 'Aucune tâche terminée'}
              {filter === 'all' && 'Aucune tâche'}
            </p>
            {filter === 'open' && <Button onClick={() => setShowNewTaskForm(true)}>Créer une tâche</Button>}
          </ListCard>
        ) : grouped ? (
          /* VUE LISTE - par état */
          TASK_GROUPS.map((group) => {
            const rows = tasks.filter((t) => groupOf(t) === group.key);
            if (rows.length === 0) return null;
            return (
              <TableGroup key={group.key} label={group.label} tone={group.tone} count={rows.length}>
                {renderTable(rows)}
              </TableGroup>
            );
          })
        ) : (
          /* VUE LISTE - tout */
          <ListCard>{renderTable(tasks)}</ListCard>
        )}
      </div>

      <WaitReasonModal
        isOpen={waitReasonModalOpen}
        onClose={() => {
          setWaitReasonModalOpen(false);
          setWaitingTask(null);
        }}
        onSubmit={handleWaitReasonSubmit}
        initialReason={waitingTask?.reason}
      />

      {editingTask && (
        <TaskEditModal
          task={editingTask}
          isOpen={showEditModal}
          onClose={handleCloseEditModal}
          onSave={handleSaveTask}
        />
      )}
    </div>
  );
}

/* Menu d'actions d'une ligne (rendu en portail : pas rogné par le cadre du tableau) */
function TaskRowMenu({
  task,
  onEdit,
  onDelete,
  onSetWaiting,
  onToggleBadge,
}: {
  task: Task;
  onEdit: () => void;
  onDelete: () => void;
  onSetWaiting: () => void;
  onToggleBadge: (name: string, variant: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Actions"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem onSelect={onEdit}>Modifier</DropdownMenuItem>
        {task.status === 'open' && <DropdownMenuItem onSelect={onSetWaiting}>Mettre en attente</DropdownMenuItem>}
        {task.status === 'en_attente' && (
          <DropdownMenuItem onSelect={onSetWaiting}>Modifier la raison d&apos;attente</DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs text-muted-foreground">Badges</DropdownMenuLabel>
        {AVAILABLE_BADGES.map(({ name, variant }) => (
          <DropdownMenuCheckboxItem
            key={name}
            checked={!!task.badges?.some((b) => b.badge === name)}
            onCheckedChange={() => onToggleBadge(name, variant)}
          >
            <Badge variant={variant}>{name}</Badge>
          </DropdownMenuCheckboxItem>
        ))}
        {!task.is_system && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => {
                if (confirm('Supprimer cette tâche ?')) onDelete();
              }}
            >
              Supprimer
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* Composant Carte Kanban */
interface KanbanCardProps {
  task: Task;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSetWaiting: () => void;
  onChangeStatus: (taskId: string, status: TaskStatus) => void;
  isOverdue: boolean;
}

function KanbanCard({
  task,
  onToggle,
  onEdit,
  onDelete,
  onSetWaiting,
  onChangeStatus,
  isOverdue,
}: KanbanCardProps) {
  const chip = 'rounded-md px-2 py-1 text-xs font-medium';
  return (
    <div
      className="cursor-pointer rounded-lg border border-border bg-card p-3 shadow-sm transition-shadow hover:shadow-md"
      onClick={onEdit}
    >
      {/* Header avec checkbox et titre */}
      <div className="flex items-start gap-2">
        <span className="mt-0.5" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            aria-label={task.status === 'done' ? 'Rouvrir la tâche' : 'Marquer comme terminée'}
            checked={task.status === 'done'}
            onCheckedChange={() => onToggle()}
          />
        </span>
        <h4
          className={`flex-1 text-sm font-medium ${
            task.status === 'done' ? 'text-muted-foreground line-through' : 'text-foreground'
          }`}
        >
          {task.title}
        </h4>
      </div>

      {/* Date d'échéance (rouge si en retard) */}
      {task.due_date && (
        <p className={`mt-2 text-xs ${isOverdue ? 'font-medium text-[#d1304a]' : 'text-muted-foreground'}`}>
          Échéance {formatShortDate(task.due_date)}
          {isOverdue && ' · en retard'}
        </p>
      )}

      {/* Raison d'attente */}
      {task.wait_reason && task.status === 'en_attente' && (
        <p className="mt-2 line-clamp-2 text-xs italic text-muted-foreground">En attente : {task.wait_reason}</p>
      )}

      {/* Description courte */}
      {task.description && (
        <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{task.description}</p>
      )}

      {/* Contexte (entité liée) */}
      {task.entity_type && (
        <div className="mt-2">
          <TaskContext task={task} />
        </div>
      )}

      {/* Badges */}
      {task.badges && task.badges.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {task.badges.slice(0, 2).map((badge) => (
            <Badge key={badge.id} variant={badge.variant} className="text-xs">
              {badge.badge}
            </Badge>
          ))}
          {task.badges.length > 2 && (
            <span className="text-xs text-muted-foreground">+{task.badges.length - 2}</span>
          )}
        </div>
      )}

      {/* Actions rapides de changement de statut */}
      <div className="mt-3 flex gap-1 border-t border-border pt-2">
        {task.status !== 'open' && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onChangeStatus(task.id, 'open');
            }}
            className={`${chip} bg-muted text-foreground hover:bg-muted/70`}
            title="Réouvrir"
          >
            Ouvrir
          </button>
        )}
        {task.status !== 'en_attente' && task.status !== 'done' && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSetWaiting();
            }}
            className={`${chip} bg-muted text-foreground hover:bg-muted/70`}
            title="Mettre en attente"
          >
            Attendre
          </button>
        )}
        {task.status !== 'done' && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onChangeStatus(task.id, 'done');
            }}
            className={`${chip} bg-muted text-foreground hover:bg-muted/70`}
            title="Terminer"
          >
            Terminer
          </button>
        )}
        {!task.is_system && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (confirm('Supprimer cette tâche ?')) {
                onDelete();
              }
            }}
            className={`${chip} ml-auto text-muted-foreground hover:bg-destructive/10 hover:text-destructive`}
            title="Supprimer"
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
}
