'use client';

import { useState } from 'react';
import { Mail, Paperclip, Check, X, Loader2, AlertTriangle } from 'lucide-react';
import type { PendingAction } from '@/lib/chat/context';
import { getStepLabelFromTool } from '@/lib/chat/working';

const EMAIL_TOOLS = new Set(['send_email', 'send_custom_email', 'reply_email']);

interface Props {
  action: PendingAction;
  onConfirm: (args: Record<string, unknown>) => void;
  onCancel: () => void;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/**
 * Draft proposed by the agent. E-mails can be edited before sending; nothing
 * is executed until the user clicks the confirm button.
 */
export function PendingActionCard({ action, onConfirm, onCancel }: Props) {
  const isEmail = EMAIL_TOOLS.has(action.tool);
  const toKey = action.tool === 'send_email' ? 'to_email' : 'to';
  const [to, setTo] = useState(str(action.args[toKey]));
  const [subject, setSubject] = useState(str(action.args.subject));
  const [body, setBody] = useState(str(action.args.body));

  const editable = action.status === 'pending' || action.status === 'error';
  const attachment =
    action.tool === 'send_email'
      ? str(action.args.entity_type)
      : str(action.args.attach_entity_type);
  const attachmentLabel = attachment === 'invoice' ? 'Facture (PDF)' : attachment === 'quote' ? 'Devis (PDF)' : '';

  const submit = () => {
    onConfirm(isEmail ? { ...action.args, [toKey]: to, subject, body } : action.args);
  };

  const inputClass =
    'w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-70';

  return (
    <div className="w-full max-w-[92%] rounded-2xl border border-primary/30 bg-card p-3.5 shadow-sm">
      <div className="mb-2.5 flex items-center gap-2 text-sm font-medium">
        {isEmail ? <Mail className="h-4 w-4 text-primary" /> : <AlertTriangle className="h-4 w-4 text-amber-500" />}
        <span>{action.tool === 'reply_email' ? 'Brouillon de réponse' : isEmail ? 'Brouillon d’e-mail' : `Confirmer : ${getStepLabelFromTool(action.tool, action.args)}`}</span>
      </div>

      {isEmail ? (
        <div className="space-y-2">
          <label className="block text-xs text-muted-foreground">
            À
            <input className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} disabled={!editable} />
          </label>
          <label className="block text-xs text-muted-foreground">
            Objet
            <input className={inputClass} value={subject} onChange={(e) => setSubject(e.target.value)} disabled={!editable} />
          </label>
          <label className="block text-xs text-muted-foreground">
            Message
            <textarea
              className={`${inputClass} min-h-[140px] resize-y leading-relaxed`}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              disabled={!editable}
            />
          </label>
          {attachmentLabel && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
              <Paperclip className="h-3 w-3" />
              {attachmentLabel}
            </div>
          )}
        </div>
      ) : (
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {Object.entries(action.args).map(([k, v]) => (
            <li key={k}>
              <span className="font-medium">{k}</span> : {typeof v === 'string' ? v : JSON.stringify(v)}
            </li>
          ))}
        </ul>
      )}

      {action.status === 'error' && action.error && (
        <p className="mt-2 text-xs text-destructive">{action.error}</p>
      )}

      <div className="mt-3 flex items-center justify-end gap-2">
        {editable && (
          <>
            <button
              type="button"
              onClick={onCancel}
              className="rounded-full px-3.5 py-1.5 text-sm text-muted-foreground hover:bg-muted"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={isEmail && (!to.trim() || !subject.trim() || !body.trim())}
              className="rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {isEmail ? 'Envoyer' : 'Confirmer'}
            </button>
          </>
        )}
        {action.status === 'running' && (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {isEmail ? 'Envoi…' : 'En cours…'}
          </span>
        )}
        {action.status === 'done' && (
          <span className="inline-flex items-center gap-1.5 text-sm text-green-600">
            <Check className="h-4 w-4" /> {isEmail ? 'Envoyé' : 'Fait'}
          </span>
        )}
        {action.status === 'cancelled' && (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <X className="h-4 w-4" /> Annulé
          </span>
        )}
      </div>
    </div>
  );
}
