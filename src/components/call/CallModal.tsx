"use client";

import { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Profile } from "@/types/database";

export type CallKind = "audio" | "video";

export interface CallSignalPayload {
  type: "offer" | "answer" | "ice" | "hangup" | "reject";
  callId: string;
  kind: CallKind;
  fromId: string;
  fromName: string;
  fromAvatar?: string | null;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

interface CallModalProps {
  mode: "outgoing" | "incoming";
  kind: CallKind;
  callId: string;
  peer: Profile;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar?: string | null;
  initialOffer?: RTCSessionDescriptionInit | null;
  onSendSignal: (payload: CallSignalPayload) => void;
  incomingSignal?: CallSignalPayload | null;
  onClose: () => void;
}

function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];
  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: process.env.NEXT_PUBLIC_TURN_USERNAME || undefined,
      credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL || undefined,
    });
  }
  return servers;
}

export function CallModal({
  mode,
  kind,
  callId,
  peer,
  currentUserId,
  currentUserName,
  currentUserAvatar,
  initialOffer,
  onSendSignal,
  incomingSignal,
  onClose,
}: CallModalProps) {
  const [status, setStatus] = useState<
    "ringing_out" | "ringing_in" | "connecting" | "connected" | "ended"
  >(mode === "incoming" ? "ringing_in" : "ringing_out");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(kind === "audio");
  const [elapsed, setElapsed] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopRingtone = () => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
  };

  const cleanup = () => {
    stopRingtone();
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
  };

  // Start subtle ringtone chime + Android vibration while ringing
  useEffect(() => {
    if (status !== "ringing_in" && status !== "ringing_out") {
      stopRingtone();
      return;
    }

    const playChime = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = status === "ringing_in" ? 523.25 : 440;
        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.5);
      } catch {
        // autoplay may be blocked before interaction
      }
      if (
        status === "ringing_in" &&
        typeof navigator !== "undefined" &&
        navigator.vibrate
      ) {
        try {
          navigator.vibrate([250, 150, 250]);
        } catch {
          // ignore
        }
      }
    };

    playChime();
    ringIntervalRef.current = setInterval(playChime, 2200);

    return () => {
      stopRingtone();
    };
  }, [status]);

  // Call duration timer
  useEffect(() => {
    if (status !== "connected") return;
    timerRef.current = setInterval(() => {
      setElapsed((s) => s + 1);
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [status]);

  const setupPeerConnection = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: kind === "video" ? { facingMode: "user" } : false,
    });
    localStreamRef.current = stream;
    if (localVideoRef.current && kind === "video") {
      localVideoRef.current.srcObject = stream;
    }

    const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
    pcRef.current = pc;

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    pc.ontrack = (event) => {
      event.streams[0]?.getTracks().forEach((t) => {
        if (!remoteStream.getTracks().some((x) => x.id === t.id)) {
          remoteStream.addTrack(t);
        }
      });
      if (remoteVideoRef.current && kind === "video") {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
        remoteAudioRef.current.play().catch(() => {});
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        onSendSignal({
          type: "ice",
          callId,
          kind,
          fromId: currentUserId,
          fromName: currentUserName,
          fromAvatar: currentUserAvatar,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        setStatus("connected");
      } else if (
        pc.connectionState === "failed" ||
        pc.connectionState === "disconnected" ||
        pc.connectionState === "closed"
      ) {
        setStatus("ended");
        setTimeout(() => {
          cleanup();
          onClose();
        }, 800);
      }
    };

    return pc;
  };

  // Outgoing call auto-starts offer
  useEffect(() => {
    if (mode !== "outgoing") return;
    let cancelled = false;
    (async () => {
      try {
        const pc = await setupPeerConnection();
        if (cancelled) return;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        onSendSignal({
          type: "offer",
          callId,
          kind,
          fromId: currentUserId,
          fromName: currentUserName,
          fromAvatar: currentUserAvatar,
          sdp: offer,
        });
      } catch {
        setErrorText("Could not access microphone or camera.");
      }
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle incoming WebRTC signals
  useEffect(() => {
    if (!incomingSignal || incomingSignal.callId !== callId) return;

    (async () => {
      const pc = pcRef.current;
      if (incomingSignal.type === "hangup" || incomingSignal.type === "reject") {
        setStatus("ended");
        cleanup();
        setTimeout(onClose, 500);
        return;
      }

      if (incomingSignal.type === "answer" && incomingSignal.sdp && pc) {
        try {
          await pc.setRemoteDescription(
            new RTCSessionDescription(incomingSignal.sdp)
          );
          for (const c of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          pendingIceRef.current = [];
          setStatus("connecting");
        } catch {
          // ignore
        }
      }

      if (incomingSignal.type === "ice" && incomingSignal.candidate) {
        if (pc && pc.remoteDescription) {
          await pc
            .addIceCandidate(new RTCIceCandidate(incomingSignal.candidate))
            .catch(() => {});
        } else {
          pendingIceRef.current.push(incomingSignal.candidate);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingSignal]);

  const handleAccept = async () => {
    stopRingtone();
    setStatus("connecting");
    try {
      const pc = await setupPeerConnection();
      if (initialOffer) {
        await pc.setRemoteDescription(new RTCSessionDescription(initialOffer));
      }
      for (const c of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      onSendSignal({
        type: "answer",
        callId,
        kind,
        fromId: currentUserId,
        fromName: currentUserName,
        fromAvatar: currentUserAvatar,
        sdp: answer,
      });
    } catch {
      setErrorText("Could not access microphone or camera.");
    }
  };

  const handleHangup = () => {
    onSendSignal({
      type: status === "ringing_in" ? "reject" : "hangup",
      callId,
      kind,
      fromId: currentUserId,
      fromName: currentUserName,
      fromAvatar: currentUserAvatar,
    });
    cleanup();
    onClose();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = () => {
    if (kind !== "video") return;
    const next = !cameraOff;
    setCameraOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const statusLabel = errorText
    ? errorText
    : status === "ringing_out"
    ? "Calling…"
    : status === "ringing_in"
    ? `Incoming ${kind} call…`
    : status === "connecting"
    ? "Connecting…"
    : status === "ended"
    ? "Call ended"
    : formatTimer(elapsed);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-slate-950/95 p-6 text-white backdrop-blur-md">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {kind === "video" && (
        <>
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={cn(
              "fixed inset-0 h-full w-full object-cover transition-opacity",
              status === "connected" ? "opacity-100" : "opacity-0"
            )}
          />
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="fixed right-4 top-4 z-10 h-36 w-24 rounded-2xl border border-white/25 bg-black object-cover shadow-xl sm:h-44 sm:w-32"
          />
        </>
      )}

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center text-center">
        <div className="relative flex items-center justify-center">
          {(status === "ringing_in" || status === "ringing_out") && (
            <>
              <span className="absolute h-36 w-36 animate-ping rounded-full bg-emerald-400/25" />
              <span className="absolute h-44 w-44 animate-pulse rounded-full bg-emerald-400/15" />
            </>
          )}
          <Avatar
            src={peer.avatar_url}
            name={peer.display_name}
            size="xl"
            className="relative h-28 w-28 border-2 border-white/30 text-2xl shadow-2xl"
          />
        </div>

        <h2 className="mt-6 text-2xl font-semibold tracking-tight">
          {peer.display_name}
        </h2>
        <p className="mt-1 text-sm text-white/75">{statusLabel}</p>
      </div>

      <div className="relative z-10 flex items-center gap-4 pb-6">
        {status === "ringing_in" ? (
          <>
            <Button
              type="button"
              size="icon"
              onClick={handleHangup}
              className="h-14 w-14 rounded-full bg-red-600 text-white hover:bg-red-700"
              aria-label="Decline call"
            >
              <PhoneOff className="h-6 w-6" />
            </Button>
            <Button
              type="button"
              size="icon"
              onClick={handleAccept}
              className="h-14 w-14 animate-bounce rounded-full bg-emerald-500 text-white hover:bg-emerald-600"
              aria-label="Accept call"
            >
              {kind === "video" ? (
                <Video className="h-6 w-6" />
              ) : (
                <Phone className="h-6 w-6" />
              )}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={toggleMute}
              className="h-12 w-12 rounded-full bg-white/15 text-white hover:bg-white/25"
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? (
                <MicOff className="h-5 w-5" />
              ) : (
                <Mic className="h-5 w-5" />
              )}
            </Button>
            {kind === "video" && (
              <Button
                type="button"
                size="icon"
                variant="secondary"
                onClick={toggleCamera}
                className="h-12 w-12 rounded-full bg-white/15 text-white hover:bg-white/25"
                aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}
              >
                {cameraOff ? (
                  <VideoOff className="h-5 w-5" />
                ) : (
                  <Video className="h-5 w-5" />
                )}
              </Button>
            )}
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="h-12 w-12 rounded-full bg-white/15 text-white hover:bg-white/25"
              aria-label="Speaker"
            >
              <Volume2 className="h-5 w-5" />
            </Button>
            <Button
              type="button"
              size="icon"
              onClick={handleHangup}
              className="h-14 w-14 rounded-full bg-red-600 text-white hover:bg-red-700"
              aria-label="End call"
            >
              <PhoneOff className="h-6 w-6" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}