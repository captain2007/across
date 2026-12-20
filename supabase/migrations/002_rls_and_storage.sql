-- =============================================================================
-- ACROSS Database Migration 002: Row Level Security (RLS) & Storage Policies
-- =============================================================================

-- Helper functions (SECURITY DEFINER to avoid recursive RLS lookups)
CREATE OR REPLACE FUNCTION is_admin(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = p_user_id
      AND role = 'admin'
      AND status = 'active'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION is_conversation_member(p_conversation_id UUID, p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM conversation_members
    WHERE conversation_id = p_conversation_id
      AND user_id = p_user_id
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION is_blocked_between(p_user_a UUID, p_user_b UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_blocks
    WHERE (blocker_id = p_user_a AND blocked_id = p_user_b)
       OR (blocker_id = p_user_b AND blocked_id = p_user_a)
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Prevent non-admin users from escalating their own role or account status
CREATE OR REPLACE FUNCTION protect_profile_sensitive_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF (auth.role() = 'authenticated' AND NOT is_admin(auth.uid())) THEN
    IF NEW.role <> OLD.role THEN
      RAISE EXCEPTION 'Forbidden: role can only be modified by server administrator.';
    END IF;
    IF NEW.status <> OLD.status THEN
      RAISE EXCEPTION 'Forbidden: account status can only be modified by server administrator.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER trg_protect_profile_sensitive_columns
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION protect_profile_sensitive_columns();

-- Auto-create profile and user_settings on auth.users signup
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_username TEXT;
  v_display_name TEXT;
  v_country TEXT;
BEGIN
  v_username := LOWER(REGEXP_REPLACE(
    COALESCE(NEW.raw_user_meta_data->>'username', SPLIT_PART(NEW.email, '@', 1)),
    '[^a-z0-9_]', '_', 'g'
  ));
  IF char_length(v_username) < 3 THEN
    v_username := 'user_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', ''), 1, 8);
  END IF;
  IF EXISTS (SELECT 1 FROM profiles WHERE username = v_username) THEN
    v_username := SUBSTRING(v_username, 1, 18) || '_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', ''), 1, 5);
  END IF;

  v_display_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''), v_username);
  v_country := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'country'), ''), 'IN');

  INSERT INTO profiles (id, username, display_name, country, role, status)
  VALUES (NEW.id, v_username, SUBSTRING(v_display_name, 1, 50), v_country, 'user', 'active');

  INSERT INTO user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- -----------------------------------------------------------------------------
-- Enable RLS on all 14 tables
-- -----------------------------------------------------------------------------
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- profiles
CREATE POLICY "profiles_select_authenticated"
  ON profiles FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR is_admin()
    OR (status = 'active' AND visibility <> 'nobody')
  );

CREATE POLICY "profiles_update_own"
  ON profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR is_admin())
  WITH CHECK (id = auth.uid() OR is_admin());

-- user_settings
CREATE POLICY "user_settings_own_all"
  ON user_settings FOR ALL TO authenticated
  USING (user_id = auth.uid() OR is_admin())
  WITH CHECK (user_id = auth.uid() OR is_admin());

-- user_blocks
CREATE POLICY "user_blocks_select_own"
  ON user_blocks FOR SELECT TO authenticated
  USING (blocker_id = auth.uid() OR is_admin());

CREATE POLICY "user_blocks_insert_own"
  ON user_blocks FOR INSERT TO authenticated
  WITH CHECK (blocker_id = auth.uid());

CREATE POLICY "user_blocks_delete_own"
  ON user_blocks FOR DELETE TO authenticated
  USING (blocker_id = auth.uid() OR is_admin());

-- message_requests
CREATE POLICY "message_requests_select_participant"
  ON message_requests FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid() OR is_admin());

CREATE POLICY "message_requests_insert_sender"
  ON message_requests FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND NOT is_blocked_between(sender_id, recipient_id)
  );

CREATE POLICY "message_requests_update_participant"
  ON message_requests FOR UPDATE TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid() OR is_admin())
  WITH CHECK (sender_id = auth.uid() OR recipient_id = auth.uid() OR is_admin());

-- conversations
CREATE POLICY "conversations_select_member"
  ON conversations FOR SELECT TO authenticated
  USING (is_conversation_member(id) OR is_admin());

CREATE POLICY "conversations_update_member"
  ON conversations FOR UPDATE TO authenticated
  USING (is_conversation_member(id) OR is_admin())
  WITH CHECK (is_conversation_member(id) OR is_admin());

-- conversation_members
CREATE POLICY "conversation_members_select_member"
  ON conversation_members FOR SELECT TO authenticated
  USING (is_conversation_member(conversation_id) OR is_admin());

CREATE POLICY "conversation_members_update_own"
  ON conversation_members FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR is_admin())
  WITH CHECK (user_id = auth.uid() OR is_admin());

-- messages
CREATE POLICY "messages_select_member"
  ON messages FOR SELECT TO authenticated
  USING (is_conversation_member(conversation_id) OR is_admin());

CREATE POLICY "messages_insert_member"
  ON messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND is_conversation_member(conversation_id)
  );

CREATE POLICY "messages_update_sender_or_member_pin"
  ON messages FOR UPDATE TO authenticated
  USING (
    sender_id = auth.uid()
    OR is_conversation_member(conversation_id)
    OR is_admin()
  )
  WITH CHECK (
    sender_id = auth.uid()
    OR is_conversation_member(conversation_id)
    OR is_admin()
  );

-- message_attachments
CREATE POLICY "attachments_select_member"
  ON message_attachments FOR SELECT TO authenticated
  USING (is_conversation_member(conversation_id) OR is_admin());

CREATE POLICY "attachments_insert_uploader"
  ON message_attachments FOR INSERT TO authenticated
  WITH CHECK (
    uploader_id = auth.uid()
    AND is_conversation_member(conversation_id)
  );

-- message_reactions
CREATE POLICY "reactions_select_member"
  ON message_reactions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM messages m
      WHERE m.id = message_reactions.message_id
        AND (is_conversation_member(m.conversation_id) OR is_admin())
    )
  );

CREATE POLICY "reactions_insert_own"
  ON message_reactions FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM messages m
      WHERE m.id = message_reactions.message_id
        AND is_conversation_member(m.conversation_id)
    )
  );

CREATE POLICY "reactions_delete_own"
  ON message_reactions FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR is_admin());

-- message_receipts
CREATE POLICY "receipts_select_member"
  ON message_receipts FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM messages m
      WHERE m.id = message_receipts.message_id
        AND (is_conversation_member(m.conversation_id) OR is_admin())
    )
  );

CREATE POLICY "receipts_upsert_own"
  ON message_receipts FOR ALL TO authenticated
  USING (user_id = auth.uid() OR is_admin())
  WITH CHECK (user_id = auth.uid() OR is_admin());

-- user_reports
CREATE POLICY "reports_insert_authenticated"
  ON user_reports FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

CREATE POLICY "reports_select_own_or_admin"
  ON user_reports FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR is_admin());

CREATE POLICY "reports_update_admin"
  ON user_reports FOR UPDATE TO authenticated
  USING (is_admin())
  WITH CHECK (is_admin());

-- notifications
CREATE POLICY "notifications_select_own"
  ON notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR is_admin());

CREATE POLICY "notifications_update_own"
  ON notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR is_admin())
  WITH CHECK (user_id = auth.uid() OR is_admin());

CREATE POLICY "notifications_insert_authenticated"
  ON notifications FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- push_subscriptions
CREATE POLICY "push_subscriptions_own"
  ON push_subscriptions FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- admin_audit_logs (admin read-only via client; writes happen via service role)
CREATE POLICY "audit_logs_select_admin"
  ON admin_audit_logs FOR SELECT TO authenticated
  USING (is_admin());

-- -----------------------------------------------------------------------------
-- Storage Buckets & Policies
-- Private media bucket: NEVER set public = true for across-media!
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'across-media',
    'across-media',
    FALSE,
    52428800,
    ARRAY[
      'image/jpeg', 'image/png', 'image/webp',
      'video/mp4', 'video/quicktime', 'video/webm',
      'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/webm', 'audio/ogg'
    ]
  ),
  (
    'across-avatars',
    'across-avatars',
    TRUE,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
ON CONFLICT (id) DO NOTHING;

-- Avatars: anyone authenticated can read; owner can upload/update inside their folder
CREATE POLICY "avatars_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'across-avatars');

CREATE POLICY "avatars_owner_write"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'across-avatars'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

CREATE POLICY "avatars_owner_update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'across-avatars'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

CREATE POLICY "avatars_owner_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'across-avatars'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

-- Private media: only uploaded via signed upload URLs or conversation member path check
CREATE POLICY "media_member_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'across-media'
    AND is_conversation_member(((storage.foldername(name))[1])::UUID)
  );
