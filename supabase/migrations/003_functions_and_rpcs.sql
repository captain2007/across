-- =============================================================================
-- ACROSS Database Migration 003: Atomic RPCs & Realtime Publication
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Accept Message Request (Atomic)
-- Enforces business rule: a conversation can only exist after recipient accepts.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION accept_message_request(p_request_id UUID)
RETURNS UUID AS $$
DECLARE
  v_req message_requests%ROWTYPE;
  v_pair_key TEXT;
  v_conversation_id UUID;
  v_recipient_name TEXT;
BEGIN
  SELECT * INTO v_req
  FROM message_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message request not found.';
  END IF;

  IF v_req.recipient_id <> auth.uid() THEN
    RAISE EXCEPTION 'Only the recipient can accept this request.';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'This request is no longer pending.';
  END IF;

  IF is_blocked_between(v_req.sender_id, v_req.recipient_id) THEN
    RAISE EXCEPTION 'Cannot accept request between blocked accounts.';
  END IF;

  v_pair_key := LEAST(v_req.sender_id::TEXT, v_req.recipient_id::TEXT)
                || ':' ||
                GREATEST(v_req.sender_id::TEXT, v_req.recipient_id::TEXT);

  SELECT id INTO v_conversation_id
  FROM conversations
  WHERE direct_pair_key = v_pair_key;

  IF v_conversation_id IS NULL THEN
    INSERT INTO conversations (type, direct_pair_key, created_by)
    VALUES ('direct', v_pair_key, v_req.sender_id)
    RETURNING id INTO v_conversation_id;

    INSERT INTO conversation_members (conversation_id, user_id, role)
    VALUES
      (v_conversation_id, v_req.sender_id, 'member'),
      (v_conversation_id, v_req.recipient_id, 'member')
    ON CONFLICT DO NOTHING;
  END IF;

  UPDATE message_requests
  SET status = 'accepted', updated_at = NOW()
  WHERE id = p_request_id;

  IF COALESCE(TRIM(v_req.intro_message), '') <> '' THEN
    INSERT INTO messages (conversation_id, sender_id, type, body)
    VALUES (v_conversation_id, v_req.sender_id, 'text', v_req.intro_message);
  END IF;

  SELECT display_name INTO v_recipient_name FROM profiles WHERE id = v_req.recipient_id;

  INSERT INTO notifications (user_id, actor_id, type, title, body, link_url)
  VALUES (
    v_req.sender_id,
    v_req.recipient_id,
    'request_accepted',
    'Request accepted',
    COALESCE(v_recipient_name, 'Someone') || ' accepted your message request.',
    '/chat/' || v_conversation_id::TEXT
  );

  RETURN v_conversation_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- -----------------------------------------------------------------------------
-- 2. Atomic Disappearing Media Consumption
-- Enforces View Once (1 view) and Allow Replay (2 views) server-side with row lock.
-- Prevents concurrent HTTP requests from bypassing viewing limits.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION consume_disappearing_media(
  p_attachment_id UUID,
  p_viewer_id UUID
)
RETURNS TABLE (
  allowed BOOLEAN,
  storage_path TEXT,
  mime_type TEXT,
  disappearing_mode disappearing_mode,
  view_count INTEGER,
  max_views INTEGER,
  remaining_views INTEGER,
  is_exhausted BOOLEAN,
  reason TEXT
) AS $$
DECLARE
  v_att message_attachments%ROWTYPE;
  v_is_member BOOLEAN;
  v_is_admin BOOLEAN;
BEGIN
  SELECT * INTO v_att
  FROM message_attachments
  WHERE id = p_attachment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT, NULL::disappearing_mode, 0, NULL::INTEGER, 0, TRUE, 'Attachment not found.';
    RETURN;
  END IF;

  v_is_admin := is_admin(p_viewer_id);
  v_is_member := is_conversation_member(v_att.conversation_id, p_viewer_id);

  IF NOT v_is_member AND NOT v_is_admin THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT, v_att.disappearing_mode, v_att.view_count, v_att.max_views, 0, TRUE, 'Unauthorized.';
    RETURN;
  END IF;

  -- Check expiration
  IF v_att.expires_at IS NOT NULL AND v_att.expires_at <= NOW() THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT, v_att.disappearing_mode, v_att.view_count, v_att.max_views, 0, TRUE, 'This media has expired.';
    RETURN;
  END IF;

  -- Keep in chat has unlimited views
  IF v_att.disappearing_mode = 'keep_in_chat' THEN
    RETURN QUERY SELECT TRUE, v_att.storage_path, v_att.mime_type, v_att.disappearing_mode, v_att.view_count, NULL::INTEGER, NULL::INTEGER, FALSE, 'OK';
    RETURN;
  END IF;

  -- Administrators can review media for moderation without exhausting recipient views
  IF v_is_admin AND NOT v_is_member THEN
    RETURN QUERY SELECT TRUE, v_att.storage_path, v_att.mime_type, v_att.disappearing_mode, v_att.view_count, v_att.max_views, GREATEST(0, v_att.max_views - v_att.view_count), v_att.consumed_at IS NOT NULL, 'Admin moderation access.';
    RETURN;
  END IF;

  -- Uploader does not consume recipient view limit
  IF v_att.uploader_id = p_viewer_id THEN
    RETURN QUERY SELECT TRUE, v_att.storage_path, v_att.mime_type, v_att.disappearing_mode, v_att.view_count, v_att.max_views, GREATEST(0, v_att.max_views - v_att.view_count), v_att.consumed_at IS NOT NULL, 'Sender preview.';
    RETURN;
  END IF;

  -- Enforce atomic limit for recipient
  IF v_att.consumed_at IS NOT NULL OR v_att.view_count >= v_att.max_views THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TEXT, v_att.disappearing_mode, v_att.view_count, v_att.max_views, 0, TRUE, 'Media view limit reached.';
    RETURN;
  END IF;

  UPDATE message_attachments
  SET
    view_count = v_att.view_count + 1,
    consumed_at = CASE WHEN (v_att.view_count + 1) >= v_att.max_views THEN NOW() ELSE NULL END,
    last_viewed_by = p_viewer_id,
    last_viewed_at = NOW()
  WHERE id = p_attachment_id
  RETURNING * INTO v_att;

  -- Notify sender that disappearing media was opened
  INSERT INTO notifications (user_id, actor_id, type, title, body, link_url)
  VALUES (
    v_att.uploader_id,
    p_viewer_id,
    'media_viewed',
    'Media viewed',
    CASE
      WHEN v_att.disappearing_mode = 'view_once' THEN 'Your view-once media was opened.'
      ELSE 'Your replayable media was viewed (' || v_att.view_count || '/' || v_att.max_views || ').'
    END,
    '/chat/' || v_att.conversation_id::TEXT
  );

  RETURN QUERY SELECT
    TRUE,
    v_att.storage_path,
    v_att.mime_type,
    v_att.disappearing_mode,
    v_att.view_count,
    v_att.max_views,
    GREATEST(0, v_att.max_views - v_att.view_count),
    v_att.consumed_at IS NOT NULL,
    'OK';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- -----------------------------------------------------------------------------
-- 3. Update Conversation Last Message Trigger
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_conversation_last_message()
RETURNS TRIGGER AS $$
DECLARE
  v_preview TEXT;
BEGIN
  v_preview := CASE NEW.type
    WHEN 'text' THEN SUBSTRING(COALESCE(NEW.body, ''), 1, 100)
    WHEN 'image' THEN 'Photo'
    WHEN 'video' THEN 'Video'
    WHEN 'voice' THEN 'Voice message'
    ELSE 'Update'
  END;

  UPDATE conversations
  SET
    last_message_id = NEW.id,
    last_message_preview = v_preview,
    last_message_at = NEW.created_at,
    updated_at = NOW()
  WHERE id = NEW.conversation_id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER trg_messages_update_conversation
  AFTER INSERT ON messages
  FOR EACH ROW EXECUTE FUNCTION update_conversation_last_message();

-- -----------------------------------------------------------------------------
-- 4. Realtime Publication
-- -----------------------------------------------------------------------------
ALTER PUBLICATION supabase_realtime ADD TABLE messages;
ALTER PUBLICATION supabase_realtime ADD TABLE conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE message_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE message_reactions;
ALTER PUBLICATION supabase_realtime ADD TABLE message_receipts;
ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
