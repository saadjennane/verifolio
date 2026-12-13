-- ============================================================================
-- 104: Gmail inbox triage
-- E-mails read from the user's Gmail, matched to clients and triaged by the
-- agent (category, priority, needs a reply, summary, suggested action).
-- ============================================================================

CREATE TABLE IF NOT EXISTS inbox_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  gmail_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  rfc_message_id TEXT,
  references_header TEXT,

  from_email TEXT NOT NULL,
  from_name TEXT,
  subject TEXT,
  snippet TEXT,
  body_excerpt TEXT,
  received_at TIMESTAMPTZ NOT NULL,

  client_id UUID REFERENCES clients(id) ON DELETE SET NULL,

  category TEXT NOT NULL DEFAULT 'unknown'
    CHECK (category IN ('client_request', 'quote_request', 'payment', 'scheduling', 'admin', 'supplier', 'newsletter', 'other', 'unknown')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('high', 'normal', 'low')),
  needs_reply BOOLEAN NOT NULL DEFAULT FALSE,
  summary TEXT,
  suggested_action TEXT,
  triaged_at TIMESTAMPTZ,

  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'handled', 'ignored')),
  handled_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  CONSTRAINT unique_user_gmail_message UNIQUE (user_id, gmail_id)
);

CREATE INDEX IF NOT EXISTS idx_inbox_messages_user_status
  ON inbox_messages(user_id, status, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbox_messages_client ON inbox_messages(client_id);

CREATE TABLE IF NOT EXISTS gmail_sync_state (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_synced_at TIMESTAMPTZ,
  last_error TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_inbox_messages_updated_at ON inbox_messages;
CREATE TRIGGER set_inbox_messages_updated_at
  BEFORE UPDATE ON inbox_messages
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE inbox_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE gmail_sync_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inbox_messages_owner ON inbox_messages;
CREATE POLICY inbox_messages_owner ON inbox_messages
  FOR ALL USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS gmail_sync_state_owner ON gmail_sync_state;
CREATE POLICY gmail_sync_state_owner ON gmail_sync_state
  FOR ALL USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

COMMENT ON TABLE inbox_messages IS 'Gmail messages read and triaged by the agent';
COMMENT ON TABLE gmail_sync_state IS 'Last Gmail inbox sync per user';
