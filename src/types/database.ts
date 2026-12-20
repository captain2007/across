export type UserRole = "user" | "admin";
export type AccountStatus = "active" | "suspended" | "deleted";
export type ProfileVisibility = "everyone" | "connections" | "nobody";
export type RequestStatus = "pending" | "accepted" | "declined" | "cancelled";
export type ConversationType = "direct" | "group";
export type MessageType = "text" | "image" | "video" | "voice" | "system";
export type DisappearingMode = "keep_in_chat" | "view_once" | "allow_replay";
export type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";
export type NotificationType =
  | "message"
  | "message_request"
  | "request_accepted"
  | "image"
  | "video"
  | "voice"
  | "media_viewed"
  | "call_incoming"
  | "call_missed"
  | "system";

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  country: string;
  avatar_url: string | null;
  role: UserRole;
  status: AccountStatus;
  visibility: ProfileVisibility;
  is_online: boolean;
  last_seen: string;
  created_at: string;
  updated_at: string;
}

export interface UserSettings {
  user_id: string;
  theme: "light" | "dark" | "system";
  push_enabled: boolean;
  show_message_preview_in_push: boolean;
  notification_sound: boolean;
  show_online_status: boolean;
  show_read_receipts: boolean;
  default_disappearing_mode: DisappearingMode;
  language: "en" | "zh-CN";
  updated_at: string;
}

export interface MessageRequest {
  id: string;
  sender_id: string;
  recipient_id: string;
  intro_message: string;
  status: RequestStatus;
  created_at: string;
  updated_at: string;
  sender?: Profile;
  recipient?: Profile;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  title: string | null;
  direct_pair_key: string | null;
  created_by: string | null;
  last_message_id: string | null;
  last_message_preview: string | null;
  last_message_at: string;
  created_at: string;
  updated_at: string;
  other_member?: Profile;
  unread_count?: number;
}

export interface MessageAttachment {
  id: string;
  message_id: string;
  conversation_id: string;
  uploader_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  disappearing_mode: DisappearingMode;
  max_views: number | null;
  view_count: number;
  expires_at: string | null;
  consumed_at: string | null;
  last_viewed_by: string | null;
  last_viewed_at: string | null;
  created_at: string;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface MessageReceipt {
  message_id: string;
  user_id: string;
  delivered_at: string | null;
  seen_at: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  type: MessageType;
  body: string | null;
  reply_to_id: string | null;
  forwarded_from_id: string | null;
  is_pinned: boolean;
  is_edited: boolean;
  edited_at: string | null;
  deleted_at: string | null;
  client_temp_id: string | null;
  translated_text: string | null;
  pinyin_text: string | null;
  transcript_text: string | null;
  created_at: string;
  updated_at: string;
  attachments?: MessageAttachment[];
  reactions?: MessageReaction[];
  receipts?: MessageReceipt[];
  sender?: Profile;
  reply_to?: Pick<Message, "id" | "body" | "type" | "sender_id"> | null;
  local_status?: "sending" | "sent" | "failed";
}

export interface NotificationItem {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: NotificationType;
  title: string;
  body: string;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface UserReport {
  id: string;
  reporter_id: string;
  reported_user_id: string | null;
  reported_message_id: string | null;
  conversation_id: string | null;
  reason: string;
  details: string;
  status: ReportStatus;
  admin_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  reporter?: Profile;
  reported_user?: Profile;
}

export interface AdminAuditLog {
  id: string;
  admin_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  admin?: Pick<Profile, "id" | "username" | "display_name">;
}
