-- ============================================================================
-- 106: Relève Gmail incrémentale et rattachement des e-mails
-- - gmail_sync_state.history_id : point de reprise de l'API Gmail history.list
-- - inbox_messages.deal_id / mission_id : rattachement à un deal ou une mission
-- - inbox_messages.draft_reply : brouillon de réponse proposé par l'IA (jamais
--   envoyé sans validation)
-- - outbound_messages.gmail_thread_id : fil Gmail d'un document envoyé, pour
--   rattacher la réponse du client au bon deal ou à la bonne mission
-- ============================================================================

ALTER TABLE gmail_sync_state ADD COLUMN IF NOT EXISTS history_id TEXT;

ALTER TABLE inbox_messages
  ADD COLUMN IF NOT EXISTS deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mission_id UUID REFERENCES missions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS draft_reply TEXT;

CREATE INDEX IF NOT EXISTS idx_inbox_messages_deal ON inbox_messages(deal_id) WHERE deal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inbox_messages_mission ON inbox_messages(mission_id) WHERE mission_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inbox_messages_thread ON inbox_messages(user_id, thread_id);

ALTER TABLE outbound_messages ADD COLUMN IF NOT EXISTS gmail_thread_id TEXT;
CREATE INDEX IF NOT EXISTS idx_outbound_messages_thread
  ON outbound_messages(user_id, gmail_thread_id) WHERE gmail_thread_id IS NOT NULL;

COMMENT ON COLUMN gmail_sync_state.history_id IS 'Dernier historyId Gmail traité (relève incrémentale)';
COMMENT ON COLUMN inbox_messages.draft_reply IS 'Brouillon de réponse proposé par l''IA, envoyé seulement après validation';
