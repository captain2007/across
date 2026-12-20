"use client";

import { useState } from "react";
import {
  Download,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Repeat2,
  Timer,
  Volume2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDuration, formatFileSize } from "@/lib/utils";
import type { MessageAttachment } from "@/types/database";

interface DisappearingMediaCardProps {
  attachment: MessageAttachment;
  isMine: boolean;
}

export function DisappearingMediaCard({
  attachment,
  isMine,
}: DisappearingMediaCardProps) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [viewCount, setViewCount] = useState(attachment.view_count);
  const [exhausted, setExhausted] = useState(
    attachment.disappearing_mode !== "keep_in_chat" &&
      (Boolean(attachment.consumed_at) ||
        (attachment.max_views !== null &&
          attachment.view_count >= attachment.max_views))
  );
  const [speed, setSpeed] = useState(1);

  const isDisappearing = attachment.disappearing_mode !== "keep_in_chat";
  const isImage = attachment.mime_type.startsWith("image/");
  const isVideo = attachment.mime_type.startsWith("video/");
  const isAudio = attachment.mime_type.startsWith("audio/");

  async function openMedia() {
    setError(null);
    setOpening(true);
    try {
      const res = await fetch("/api/media/consume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attachmentId: attachment.id }),
      });
      const data = await res.json();

      if (!res.ok || !data.allowed) {
        setExhausted(Boolean(data.isExhausted ?? true));
        setError(data.reason || "Media is no longer available.");
        return;
      }

      setSignedUrl(data.signedUrl);
      if (typeof data.viewCount === "number") setViewCount(data.viewCount);
      if (data.isExhausted && !isMine) {
        setExhausted(true);
      }
    } catch {
      setError("Could not load media. Check your connection.");
    } finally {
      setOpening(false);
    }
  }

  function closeModal() {
    setSignedUrl(null);
  }

  const modeLabel =
    attachment.disappearing_mode === "view_once"
      ? "View Once"
      : attachment.disappearing_mode === "allow_replay"
      ? `Replay (${viewCount}/${attachment.max_views ?? 2})`
      : "Keep in Chat";

  return (
    <>
      <div className="w-60 max-w-full overflow-hidden rounded-xl border border-border/60 bg-background/40 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <Badge variant={isDisappearing ? "default" : "secondary"} className="gap-1">
            {attachment.disappearing_mode === "view_once" ? (
              <Timer className="h-3 w-3" />
            ) : attachment.disappearing_mode === "allow_replay" ? (
              <Repeat2 className="h-3 w-3" />
            ) : isAudio ? (
              <Volume2 className="h-3 w-3" />
            ) : (
              <Eye className="h-3 w-3" />
            )}
            {modeLabel}
          </Badge>
          <span className="text-[10px] opacity-70">
            {isAudio && attachment.duration_seconds
              ? formatDuration(attachment.duration_seconds)
              : formatFileSize(attachment.file_size_bytes)}
          </span>
        </div>

        <button
          type="button"
          onClick={openMedia}
          disabled={opening || (exhausted && !isMine)}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-muted/80 px-3 py-4 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
        >
          {opening ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : exhausted && !isMine ? (
            <>
              <EyeOff className="h-4 w-4" />
              Opened
            </>
          ) : (
            <>
              {isVideo || isAudio ? (
                <Play className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
              {isDisappearing
                ? isImage
                  ? "Tap to view photo"
                  : isVideo
                  ? "Tap to watch video"
                  : "Tap to listen"
                : isImage
                ? "View photo"
                : isVideo
                ? "Play video"
                : "Play voice message"}
            </>
          )}
        </button>

        {error && <p className="mt-1.5 text-[11px] text-destructive">{error}</p>}
      </div>

      {/* Secure preview modal */}
      {signedUrl && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="mb-3 flex w-full max-w-3xl items-center justify-between text-white">
            <div className="flex items-center gap-2 text-xs">
              <Badge variant="outline" className="border-white/30 text-white">
                {modeLabel}
              </Badge>
              {isDisappearing && (
                <span className="text-white/70">
                  Link expires in 60s · Screenshots cannot be blocked on web
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {!isDisappearing && (
                <a
                  href={signedUrl}
                  download={attachment.file_name}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
                  aria-label="Download media"
                >
                  <Download className="h-4 w-4" />
                </a>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={closeModal}
                className="bg-white/10 text-white hover:bg-white/20"
                aria-label="Close media preview"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex max-h-[80dvh] w-full max-w-3xl items-center justify-center">
            {isImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={signedUrl}
                alt={attachment.file_name}
                className="max-h-[78dvh] rounded-xl object-contain"
              />
            )}
            {isVideo && (
              <video
                src={signedUrl}
                controls
                playsInline
                autoPlay
                className="max-h-[78dvh] w-full rounded-xl bg-black"
              />
            )}
            {isAudio && (
              <div className="w-full max-w-md rounded-2xl bg-card p-6 text-foreground">
                <p className="mb-3 text-sm font-medium">{attachment.file_name}</p>
                <audio
                  src={signedUrl}
                  controls
                  autoPlay
                  className="w-full"
                  onPlay={(e) => {
                    e.currentTarget.playbackRate = speed;
                  }}
                />
                <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Playback speed</span>
                  <div className="flex gap-1">
                    {[1, 1.5, 2].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setSpeed(rate)}
                        className={`rounded-lg px-2 py-1 ${
                          speed === rate
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary"
                        }`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
