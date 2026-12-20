"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, Send, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/utils";
import { getSupportedAudioMimeType } from "@/lib/utils/media";

interface VoiceRecorderProps {
  onSend: (file: File, durationSeconds: number) => Promise<void>;
  onCancel: () => void;
  disabled?: boolean;
}

export function VoiceRecorder({ onSend, onCancel, disabled }: VoiceRecorderProps) {
  const [phase, setPhase] = useState<"idle" | "recording" | "preview" | "sending">(
    "idle"
  );
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [playing, setPlaying] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      stopStream();
      if (timerRef.current) clearInterval(timerRef.current);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  async function startRecording() {
    setError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError("Voice recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const ext = finalMime.includes("mp4")
          ? "m4a"
          : finalMime.includes("ogg")
          ? "ogg"
          : "webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        const file = new File([blob], `voice-${Date.now()}.${ext}`, {
          type: finalMime.split(";")[0],
        });
        setAudioFile(file);
        setAudioUrl(URL.createObjectURL(blob));
        setPhase("preview");
        stopStream();
      };

      recorderRef.current = recorder;
      recorder.start(250);
      setSeconds(0);
      setPhase("recording");
      timerRef.current = setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError("Microphone permission denied or unavailable.");
      stopStream();
    }
  }

  function stopRecording() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  function handleDiscard() {
    stopRecording();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setAudioFile(null);
    setSeconds(0);
    setPhase("idle");
    onCancel();
  }

  async function handleSend() {
    if (!audioFile) return;
    setPhase("sending");
    try {
      await onSend(audioFile, seconds);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send voice note.");
      setPhase("preview");
    }
  }

  function togglePreview() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play().catch(() => {});
      setPlaying(true);
    }
  }

  return (
    <div className="flex flex-1 items-center gap-2 rounded-2xl border border-border bg-secondary/60 px-3 py-1.5">
      {error && <span className="flex-1 text-xs text-destructive">{error}</span>}

      {!error && phase === "idle" && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleDiscard}
            aria-label="Cancel voice message"
          >
            <Trash2 className="h-4 w-4 text-muted-foreground" />
          </Button>
          <span className="flex-1 text-xs text-muted-foreground">
            Tap microphone to record
          </span>
          <Button
            type="button"
            size="icon"
            onClick={startRecording}
            disabled={disabled}
            aria-label="Start recording"
          >
            <Mic className="h-4 w-4" />
          </Button>
        </>
      )}

      {!error && phase === "recording" && (
        <>
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" />
          <span className="flex-1 text-sm font-medium tabular-nums">
            Recording {formatDuration(seconds)}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleDiscard}
            aria-label="Cancel recording"
          >
            <Trash2 className="h-4 w-4 text-muted-foreground" />
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="icon"
            onClick={stopRecording}
            aria-label="Stop recording"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </Button>
        </>
      )}

      {!error && (phase === "preview" || phase === "sending") && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={togglePreview}
            aria-label={playing ? "Pause preview" : "Play preview"}
          >
            {playing ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </Button>
          <span className="flex-1 text-xs font-medium tabular-nums text-muted-foreground">
            Voice note · {formatDuration(seconds)}
          </span>
          {audioUrl && (
            <audio
              ref={audioRef}
              src={audioUrl}
              onEnded={() => setPlaying(false)}
              className="hidden"
            />
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleDiscard}
            disabled={phase === "sending"}
            aria-label="Discard voice message"
          >
            <Trash2 className="h-4 w-4 text-muted-foreground" />
          </Button>
          <Button
            type="button"
            size="icon"
            onClick={handleSend}
            disabled={phase === "sending"}
            aria-label="Send voice message"
          >
            <Send className="h-4 w-4" />
          </Button>
        </>
      )}
    </div>
  );
}
