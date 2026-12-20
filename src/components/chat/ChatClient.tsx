"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Flag,
  Image as ImageIcon,
  Info,
  Loader2,
  Mic,
  Paperclip,
  Pin,
  Repeat2,
  Reply,
  Search,
  Send,
  ShieldBan,
  Smile,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DisappearingMediaCard } from "@/components/media/DisappearingMediaCard";
import { VoiceRecorder } from "@/components/voice/VoiceRecorder";
import { createClient } from "@/lib/supabase/client";
import {
  cn,
  formatConversationTime,
  formatLastSeen,
  formatMessageTime,
  getCountryLabel,
} from "@/lib/utils";
import { compressImageIfNeeded, validateMediaFile } from "@/lib/utils/media";
import type {
  Conversation,
  DisappearingMode,
  Message,
  MessageAttachment,
  MessageReaction,
  Profile,
} from "@/types/database";

const QUICK_EMOJIS = ["👍", "❤️", "😂", "🙏", "🔥", "🎉"];
const PAGE_SIZE = 30;

interface ChatClientProps {
  currentUser: Profile;
  initialConversations: Conversation[];
  activeConversationId?: string;
}

export function ChatClient({
  currentUser,
  initialConversations,
  activeConversationId,
}: ChatClientProps) {
  const supabase = useMemo(() => createClient(), []);
  const [conversations, setConversations] =
    useState<Conversation[]>(initialConversations);
  const [convSearch, setConvSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | undefined>(
    activeConversationId
  );

  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [msgSearch, setMsgSearch] = useState("");
  const [showMsgSearch, setShowMsgSearch] = useState(false);
  const [showInfo, setShowInfo] = useState(false);

  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [showRecorder, setShowRecorder] = useState(false);
  const [showMediaMenu, setShowMediaMenu] = useState(false);
  const [disappearingMode, setDisappearingMode] =
    useState<DisappearingMode>("keep_in_chat");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [typingPeerName, setTypingPeerName] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Harassment or spam");

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peerTypingExpireRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const realtimeChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(
    null
  );

  const activeConversation = conversations.find((c) => c.id === selectedId);
  const peer = activeConversation?.other_member;

  const filteredConversations = conversations.filter((c) => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return true;
    const name = c.other_member?.display_name?.toLowerCase() ?? "";
    const handle = c.other_member?.username?.toLowerCase() ?? "";
    return name.includes(q) || handle.includes(q);
  });

  const visibleMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => (m.body ?? "").toLowerCase().includes(q));
  }, [messages, msgSearch]);

  const loadMessages = useCallback(
    async (convId: string, before?: string) => {
      setLoadingMsgs(true);
      try {
        let query = supabase
          .from("messages")
          .select(
            "*, attachments:message_attachments(*), reactions:message_reactions(*)"
          )
          .eq("conversation_id", convId)
          .order("created_at", { ascending: false })
          .limit(PAGE_SIZE);

        if (before) {
          query = query.lt("created_at", before);
        }

        const { data, error } = await query;
        if (error) return;

        const batch = ((data ?? []) as Message[]).reverse();
        setHasMore(batch.length === PAGE_SIZE);
        setMessages((prev) => (before ? [...batch, ...prev] : batch));

        if (!before) {
          setTimeout(() => {
            bottomRef.current?.scrollIntoView({ behavior: "auto" });
          }, 50);
        }
      } finally {
        setLoadingMsgs(false);
      }
    },
    [supabase]
  );

  useEffect(() => {
    setSelectedId(activeConversationId);
  }, [activeConversationId]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      setTypingPeerName(null);
      return;
    }
    loadMessages(selectedId);

    const msgChannel = supabase
      .channel(`conv:${selectedId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${selectedId}`,
        },
        async (payload) => {
          const newMsg = payload.new as Message;
          if (newMsg.sender_id !== currentUser.id) {
            setTypingPeerName(null);
          }
          let attachments: MessageAttachment[] = [];
          if (newMsg.type !== "text" && newMsg.type !== "system") {
            const { data: att } = await supabase
              .from("message_attachments")
              .select("*")
              .eq("message_id", newMsg.id);
            attachments = (att ?? []) as MessageAttachment[];
          }

          setMessages((prev) => {
            const withoutTemp = prev.filter(
              (m) =>
                m.id !== newMsg.id &&
                (!newMsg.client_temp_id || m.client_temp_id !== newMsg.client_temp_id)
            );
            return [...withoutTemp, { ...newMsg, attachments, reactions: [] }];
          });
          setTimeout(() => {
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
          }, 40);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${selectedId}`,
        },
        (payload) => {
          const updated = payload.new as Message;
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "message_reactions",
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const reaction = payload.new as MessageReaction;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === reaction.message_id
                  ? { ...m, reactions: [...(m.reactions ?? []), reaction] }
                  : m
              )
            );
          } else if (payload.eventType === "DELETE") {
            const oldR = payload.old as { id: string; message_id: string };
            setMessages((prev) =>
              prev.map((m) =>
                m.id === oldR.message_id
                  ? {
                      ...m,
                      reactions: (m.reactions ?? []).filter((r) => r.id !== oldR.id),
                    }
                  : m
              )
            );
          }
        }
      )
      .subscribe();

    // Presence (online/offline) + Broadcast (instant Instagram-style typing indicator)
    const liveChannel = supabase.channel(`live:${selectedId}`, {
      config: {
        presence: { key: currentUser.id },
        broadcast: { self: false },
      },
    });

    liveChannel
      .on("presence", { event: "sync" }, () => {
        const state = liveChannel.presenceState();
        setOnlineIds(new Set(Object.keys(state)));
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!payload || payload.userId === currentUser.id) return;
        if (peerTypingExpireRef.current) {
          clearTimeout(peerTypingExpireRef.current);
        }
        if (payload.typing) {
          setTypingPeerName(payload.name || "Typing");
          setTimeout(() => {
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
          }, 40);
          peerTypingExpireRef.current = setTimeout(() => {
            setTypingPeerName(null);
          }, 3000);
        } else {
          setTypingPeerName(null);
        }
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await liveChannel.track({ online_at: new Date().toISOString() });
        }
      });

    realtimeChannelRef.current = liveChannel;

    return () => {
      if (typingStopRef.current) clearTimeout(typingStopRef.current);
      if (peerTypingExpireRef.current) clearTimeout(peerTypingExpireRef.current);
      supabase.removeChannel(msgChannel);
      supabase.removeChannel(liveChannel);
      realtimeChannelRef.current = null;
      setTypingPeerName(null);
    };
  }, [selectedId, supabase, loadMessages, currentUser.id]);

  // Keep conversation list live
  useEffect(() => {
    const channel = supabase
      .channel("conv-list-updates")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversations" },
        (payload) => {
          const updated = payload.new as Conversation;
          setConversations((prev) =>
            prev
              .map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
              .sort(
                (a, b) =>
                  new Date(b.last_message_at).getTime() -
                  new Date(a.last_message_at).getTime()
              )
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  function sendTypingSignal(isTyping: boolean) {
    realtimeChannelRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: {
        userId: currentUser.id,
        name: currentUser.display_name,
        typing: isTyping,
      },
    });
  }

  function handleDraftChange(value: string) {
    setDraft(value);
    const hasText = value.trim().length > 0;
    const now = Date.now();
    if (hasText && now - lastTypingSentRef.current > 900) {
      lastTypingSentRef.current = now;
      sendTypingSignal(true);
    } else if (!hasText) {
      sendTypingSignal(false);
    }
    if (typingStopRef.current) clearTimeout(typingStopRef.current);
    if (hasText) {
      typingStopRef.current = setTimeout(() => sendTypingSignal(false), 2000);
    }
  }

  async function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !draft.trim()) return;

    const text = draft.trim();
    setDraft("");
    sendTypingSignal(false);

    if (editingMsg) {
      const targetId = editingMsg.id;
      setEditingMsg(null);
      await supabase
        .from("messages")
        .update({
          body: text,
          is_edited: true,
          edited_at: new Date().toISOString(),
        })
        .eq("id", targetId)
        .eq("sender_id", currentUser.id);
      return;
    }

    const tempId = `temp-${Date.now()}`;
    const optimistic: Message = {
      id: tempId,
      conversation_id: selectedId,
      sender_id: currentUser.id,
      type: "text",
      body: text,
      reply_to_id: replyTo?.id ?? null,
      forwarded_from_id: null,
      is_pinned: false,
      is_edited: false,
      edited_at: null,
      deleted_at: null,
      client_temp_id: tempId,
      translated_text: null,
      pinyin_text: null,
      transcript_text: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      local_status: "sending",
    };
    setReplyTo(null);
    setMessages((prev) => [...prev, optimistic]);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 20);

    const { error } = await supabase.from("messages").insert({
      conversation_id: selectedId,
      sender_id: currentUser.id,
      type: "text",
      body: text,
      reply_to_id: optimistic.reply_to_id,
      client_temp_id: tempId,
    });

    if (error) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, local_status: "failed" } : m))
      );
      return;
    }

    if (peer) {
      await supabase.from("notifications").insert({
        user_id: peer.id,
        actor_id: currentUser.id,
        type: "message",
        title: `New message from ${currentUser.display_name}`,
        body: "Tap to open the conversation.",
        link_url: `/chat/${selectedId}`,
      });
      fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientId: peer.id,
          title: `Message from ${currentUser.display_name}`,
          url: `/chat/${selectedId}`,
        }),
      }).catch(() => {});
    }
  }

  async function uploadAndSendMedia(
    rawFile: File,
    mediaKind: "image" | "video" | "voice",
    durationSeconds?: number
  ) {
    if (!selectedId) return;
    setUploadError(null);
    setShowMediaMenu(false);
    const check = validateMediaFile(rawFile, mediaKind);
    if (!check.valid) {
      setUploadError(check.error || "Invalid file.");
      return;
    }

    setUploading(true);
    try {
      const file =
        mediaKind === "image" ? await compressImageIfNeeded(rawFile) : rawFile;

      const signRes = await fetch("/api/media/sign-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: selectedId,
          fileName: file.name,
          mimeType: file.type,
          fileSizeBytes: file.size,
          mediaKind,
        }),
      });
      const signData = await signRes.json();
      if (!signRes.ok) {
        throw new Error(signData.error || "Could not prepare upload.");
      }

      const uploadRes = await fetch(signData.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploadRes.ok) {
        throw new Error("Upload failed. Please try again.");
      }

      const { data: msg, error: msgErr } = await supabase
        .from("messages")
        .insert({
          conversation_id: selectedId,
          sender_id: currentUser.id,
          type: mediaKind,
          body: null,
        })
        .select("*")
        .single();

      if (msgErr || !msg) throw new Error(msgErr?.message || "Message creation failed.");

      const maxViews =
        disappearingMode === "view_once"
          ? 1
          : disappearingMode === "allow_replay"
          ? 2
          : null;

      await supabase.from("message_attachments").insert({
        message_id: msg.id,
        conversation_id: selectedId,
        uploader_id: currentUser.id,
        storage_path: signData.storagePath,
        file_name: file.name,
        mime_type: file.type.split(";")[0],
        file_size_bytes: file.size,
        duration_seconds: durationSeconds ?? null,
        disappearing_mode: disappearingMode,
        max_views: maxViews,
      });

      setDisappearingMode("keep_in_chat");
      await loadMessages(selectedId);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const kind = file.type.startsWith("video/")
      ? "video"
      : file.type.startsWith("audio/")
      ? "voice"
      : "image";
    await uploadAndSendMedia(file, kind);
  }

  function pickMediaWithMode(mode: DisappearingMode) {
    setDisappearingMode(mode);
    setShowMediaMenu(false);
    fileInputRef.current?.click();
  }

  async function toggleReaction(message: Message, emoji: string) {
    const existing = (message.reactions ?? []).find(
      (r) => r.user_id === currentUser.id && r.emoji === emoji
    );
    if (existing) {
      await supabase.from("message_reactions").delete().eq("id", existing.id);
    } else {
      await supabase.from("message_reactions").insert({
        message_id: message.id,
        user_id: currentUser.id,
        emoji,
      });
    }
  }

  async function togglePin(message: Message) {
    await supabase
      .from("messages")
      .update({ is_pinned: !message.is_pinned })
      .eq("id", message.id);
  }

  async function softDelete(message: Message) {
    await supabase
      .from("messages")
      .update({ deleted_at: new Date().toISOString(), body: null })
      .eq("id", message.id)
      .eq("sender_id", currentUser.id);
  }

  async function handleBlockPeer() {
    if (!peer) return;
    await supabase.from("user_blocks").insert({
      blocker_id: currentUser.id,
      blocked_id: peer.id,
      reason: "Blocked from conversation",
    });
    setShowInfo(false);
  }

  async function handleReportPeer() {
    if (!peer || !selectedId) return;
    await supabase.from("user_reports").insert({
      reporter_id: currentUser.id,
      reported_user_id: peer.id,
      conversation_id: selectedId,
      reason: reportReason,
      details: "Reported from conversation info panel",
    });
    setReportOpen(false);
  }

  const peerOnline = peer ? onlineIds.has(peer.id) || peer.is_online : false;

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      {/* Conversation Sidebar */}
      <section
        className={cn(
          "flex h-full w-full shrink-0 flex-col border-r border-border bg-card md:w-[300px] lg:w-[340px]",
          selectedId ? "hidden md:flex" : "flex"
        )}
      >
        <div className="safe-top border-b border-border px-4 py-3">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold tracking-tight">Chats</h1>
            <Link href="/discover">
              <Button variant="ghost" size="sm">
                New chat
              </Button>
            </Link>
          </div>
          <div className="relative mt-2.5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search conversations"
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              className="h-9 bg-muted/60 pl-9"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pb-20 md:pb-2">
          {filteredConversations.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <p className="text-sm font-medium">No conversations yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Discover users by username and send a message request to start chatting.
              </p>
              <Link href="/discover" className="mt-4">
                <Button size="sm">Find people</Button>
              </Link>
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const other = conv.other_member;
              const active = conv.id === selectedId;
              return (
                <Link
                  key={conv.id}
                  href={`/chat/${conv.id}`}
                  className={cn(
                    "flex items-center gap-3 border-b border-border/50 px-4 py-3 transition-colors",
                    active ? "bg-accent/70" : "hover:bg-muted/60"
                  )}
                >
                  <Avatar
                    src={other?.avatar_url}
                    name={other?.display_name || "User"}
                    online={other ? onlineIds.has(other.id) || other.is_online : false}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">
                        {other?.display_name || "Connection"}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {formatConversationTime(conv.last_message_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {conv.last_message_preview || "Start your conversation"}
                    </p>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </section>

      {/* Main Chat Pane */}
      <section
        className={cn(
          "flex h-full min-w-0 flex-1 flex-col bg-background",
          !selectedId ? "hidden md:flex" : "flex"
        )}
      >
        {!activeConversation ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
              <Send className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold">Select a conversation</h2>
            <p className="mt-1 max-w-xs text-sm text-muted-foreground">
              Choose an accepted connection from the left or search for someone new in Discover.
            </p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <header className="safe-top flex h-16 shrink-0 items-center justify-between border-b border-border bg-card px-3 sm:px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <Link
                  href="/chat"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl hover:bg-muted md:hidden"
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="h-5 w-5" />
                </Link>
                <Avatar
                  src={peer?.avatar_url}
                  name={peer?.display_name || "User"}
                  online={peerOnline}
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {peer?.display_name || "Connection"}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {typingPeerName ? (
                      <span className="font-medium text-primary">Typing…</span>
                    ) : peer ? (
                      formatLastSeen(peer.last_seen, peerOnline)
                    ) : (
                      "Connected"
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowMsgSearch((v) => !v)}
                  aria-label="Search messages"
                >
                  <Search className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowInfo((v) => !v)}
                  aria-label="Conversation info"
                >
                  <Info className="h-4 w-4" />
                </Button>
              </div>
            </header>

            {showMsgSearch && (
              <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-4 py-2">
                <Input
                  placeholder="Search inside this chat…"
                  value={msgSearch}
                  onChange={(e) => setMsgSearch(e.target.value)}
                  className="h-8"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setMsgSearch("");
                    setShowMsgSearch(false);
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}

            {/* Message Stream */}
            <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-5">
              {hasMore && (
                <div className="mb-4 flex justify-center">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadMessages(activeConversation.id, messages[0]?.created_at)}
                    disabled={loadingMsgs}
                  >
                    {loadingMsgs ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Load earlier messages
                  </Button>
                </div>
              )}

              <div className="mx-auto flex max-w-3xl flex-col gap-2">
                {visibleMessages.map((msg) => {
                  const isMine = msg.sender_id === currentUser.id;
                  const groupedReactions = (msg.reactions ?? []).reduce<
                    Record<string, number>
                  >((acc, r) => {
                    acc[r.emoji] = (acc[r.emoji] ?? 0) + 1;
                    return acc;
                  }, {});

                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        "group flex flex-col",
                        isMine ? "items-end" : "items-start"
                      )}
                    >
                      <div
                        className={cn(
                          "relative max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] shadow-sm sm:max-w-[72%]",
                          isMine
                            ? "rounded-br-md bg-primary text-primary-foreground"
                            : "rounded-bl-md border border-border bg-card text-foreground"
                        )}
                      >
                        {msg.is_pinned && (
                          <div className="mb-1 flex items-center gap-1 text-[10px] opacity-80">
                            <Pin className="h-3 w-3" /> Pinned
                          </div>
                        )}

                        {msg.deleted_at ? (
                          <p className="italic opacity-70">Message deleted</p>
                        ) : (
                          <>
                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className="mb-1.5 flex flex-col gap-1.5">
                                {msg.attachments.map((att) => (
                                  <DisappearingMediaCard
                                    key={att.id}
                                    attachment={att}
                                    isMine={isMine}
                                  />
                                ))}
                              </div>
                            )}
                            {msg.body && (
                              <p className="whitespace-pre-wrap break-words leading-relaxed">
                                {msg.body}
                              </p>
                            )}
                          </>
                        )}

                        <div
                          className={cn(
                            "mt-1 flex items-center justify-end gap-1 text-[10px]",
                            isMine ? "text-primary-foreground/75" : "text-muted-foreground"
                          )}
                        >
                          {msg.is_edited && <span>edited</span>}
                          <span>{formatMessageTime(msg.created_at)}</span>
                          {isMine &&
                            (msg.local_status === "sending" ? (
                              <Clock className="h-3 w-3" />
                            ) : msg.local_status === "failed" ? (
                              <span className="text-red-200">!</span>
                            ) : peerOnline ? (
                              <CheckCheck className="h-3 w-3" />
                            ) : (
                              <Check className="h-3 w-3" />
                            ))}
                        </div>
                      </div>

                      {Object.keys(groupedReactions).length > 0 && (
                        <div className="mt-0.5 flex flex-wrap gap-1 px-1">
                          {Object.entries(groupedReactions).map(([emoji, count]) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => toggleReaction(msg, emoji)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-sm shadow-sm"
                            >
                              <span>{emoji}</span>
                              <span className="text-muted-foreground">{count}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {!msg.deleted_at && (
                        <div className="mt-1 flex items-center gap-1.5 opacity-90 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                          {QUICK_EMOJIS.slice(0, 3).map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => toggleReaction(msg, em)}
                              className="rounded-lg px-1.5 py-0.5 text-base hover:bg-muted"
                              aria-label={`React ${em}`}
                            >
                              {em}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setReplyTo(msg)}
                            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label="Reply"
                          >
                            <Reply className="h-3.5 w-3.5" />
                          </button>
                          {msg.body && (
                            <button
                              type="button"
                              onClick={() => navigator.clipboard?.writeText(msg.body || "")}
                              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                              aria-label="Copy"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => togglePin(msg)}
                            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label="Pin"
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                          {isMine && msg.type === "text" && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsg(msg);
                                setDraft(msg.body || "");
                              }}
                              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                              aria-label="Edit"
                            >
                              <Smile className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => softDelete(msg)}
                              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                              aria-label="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Instagram-style animated typing bubble */}
                {typingPeerName && (
                  <div className="flex items-end gap-2 pt-1" aria-live="polite">
                    <Avatar
                      src={peer?.avatar_url}
                      name={peer?.display_name || typingPeerName}
                      size="sm"
                    />
                    <div className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md border border-border bg-card px-3.5 py-2.5 shadow-sm">
                      <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/70 [animation-delay:0ms] [animation-duration:900ms]" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/70 [animation-delay:150ms] [animation-duration:900ms]" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/70 [animation-delay:300ms] [animation-duration:900ms]" />
                    </div>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            </div>

            {/* Composer */}
            <footer className="safe-bottom relative border-t border-border bg-card px-3 py-2.5 sm:px-4">
              {uploadError && (
                <p className="mb-2 text-xs text-destructive">{uploadError}</p>
              )}

              {(replyTo || editingMsg) && (
                <div className="mb-2 flex items-center justify-between rounded-xl bg-muted px-3 py-1.5 text-xs">
                  <span className="truncate text-muted-foreground">
                    {editingMsg
                      ? `Editing: ${editingMsg.body}`
                      : `Replying to: ${replyTo?.body || replyTo?.type}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMsg(null);
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Popover media mode picker: ONLY visible when user taps the paperclip */}
              {showMediaMenu && (
                <div className="mb-2 rounded-2xl border border-border bg-card p-2 shadow-lg">
                  <div className="mb-1.5 flex items-center justify-between px-2">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Choose media mode
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowMediaMenu(false)}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Close media menu"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid gap-1 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => pickMediaWithMode("keep_in_chat")}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-muted"
                    >
                      <ImageIcon className="h-4 w-4 text-primary" />
                      <span>Keep in Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => pickMediaWithMode("view_once")}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-muted"
                    >
                      <Timer className="h-4 w-4 text-primary" />
                      <span>View Once</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => pickMediaWithMode("allow_replay")}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-muted"
                    >
                      <Repeat2 className="h-4 w-4 text-primary" />
                      <span>Allow Replay (2x)</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/mp4,audio/aac,audio/webm"
                  onChange={handleFileSelect}
                  className="hidden"
                />

                {showRecorder ? (
                  <VoiceRecorder
                    onSend={async (file, dur) => {
                      await uploadAndSendMedia(file, "voice", dur);
                    }}
                    onCancel={() => setShowRecorder(false)}
                    disabled={uploading}
                  />
                ) : (
                  <form
                    onSubmit={handleSendText}
                    className="flex flex-1 items-center gap-2"
                  >
                    <Button
                      type="button"
                      variant={showMediaMenu ? "secondary" : "ghost"}
                      size="icon"
                      onClick={() => setShowMediaMenu((v) => !v)}
                      disabled={uploading}
                      aria-label="Attach image or video"
                    >
                      {uploading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Paperclip className="h-5 w-5" />
                      )}
                    </Button>
                    <Input
                      value={draft}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      placeholder="Write a message…"
                      className="flex-1 rounded-full bg-muted/60"
                    />
                    {draft.trim() ? (
                      <Button type="submit" size="icon" aria-label="Send message">
                        <Send className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setShowRecorder(true)}
                        aria-label="Record voice message"
                      >
                        <Mic className="h-5 w-5" />
                      </Button>
                    )}
                  </form>
                )}
              </div>
            </footer>
          </>
        )}
      </section>

      {/* Optional Info Drawer */}
      {showInfo && peer && (
        <aside className="hidden w-[280px] shrink-0 flex-col border-l border-border bg-card p-5 lg:flex">
          <div className="flex flex-col items-center text-center">
            <Avatar src={peer.avatar_url} name={peer.display_name} size="xl" online={peerOnline} />
            <h3 className="mt-3 text-base font-semibold">{peer.display_name}</h3>
            <p className="text-xs text-muted-foreground">@{peer.username}</p>
            <Badge className="mt-2">{getCountryLabel(peer.country)}</Badge>
            {peer.bio && (
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                {peer.bio}
              </p>
            )}
          </div>

          <div className="mt-6 space-y-2 border-t border-border pt-4">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Safety
            </p>
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-start"
              onClick={handleBlockPeer}
            >
              <ShieldBan className="h-4 w-4" />
              Block @{peer.username}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-start text-destructive"
              onClick={() => setReportOpen((v) => !v)}
            >
              <Flag className="h-4 w-4" />
              Report account
            </Button>

            {reportOpen && (
              <div className="mt-2 space-y-2 rounded-xl border border-border p-3">
                <Input
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="h-8 text-xs"
                />
                <Button size="sm" className="w-full" onClick={handleReportPeer}>
                  Submit report
                </Button>
              </div>
            )}
          </div>

          <div className="mt-auto rounded-xl bg-muted/60 p-3 text-[11px] text-muted-foreground">
            <p className="flex items-center gap-1.5 font-medium text-foreground">
              <ImageIcon className="h-3.5 w-3.5" />
              Media privacy
            </p>
            <p className="mt-1 leading-relaxed">
              Messages are encrypted in transit and at rest. Authorized admins may
              review reported content per our privacy policy.
            </p>
          </div>
        </aside>
      )}
    </div>
  );
}
