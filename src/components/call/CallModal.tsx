"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, RefreshCw, Video, VideoOff } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { formatDuration } from "@/lib/utils";
import type { Profile } from "@/types/database";

export type CallMode = "audio" | "video";
type CallPhase = "calling" | "incoming" | "connected" | "ended";

interface CallSignal {
  type: "offer" | "answer" | "ice" | "hangup" | "decline";
  senderId: string;
  senderName: string;
  mode: CallMode;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

interface CallModalProps {
  conversationId: string;
  currentUser: Profile;
  peer: Profile;
  initialMode: CallMode;
  incomingOffer?: { mode: CallMode; sdp: RTCSessionDescriptionInit } | null;
  onClose: () => void;
}

function getIceServers(): RTCIceServer[] {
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
  conversationId,
  currentUser,
  peer,
  initialMode,
  incomingOffer,
  onClose,
}: CallModalProps) {
  const [phase, setPhase] = useState<CallPhase>(incomingOffer ? "incoming" : "calling");
  const [mode, setMode] = useState<CallMode>(incomingOffer?.mode ?? initialMode);
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const cleanup = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
  }, []);

  // Gentle incoming ringtone + mobile vibration
  useEffect(() => {
    if (phase !== "incoming") return;
    let alive = true;
    const playChime = () => {
      try {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate([250, 150, 250]);
        }
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.18);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.55);
        setTimeout(() => ctx.close().catch(() => {}), 700);
      } catch {
        // Ignore autoplay restrictions
      }
    };
    playChime();
    const interval = setInterval(() => {
      if (alive) playChime();
    }, 2400);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, [phase]);

  const sendSignal = useCallback(
    async (signal: Omit<CallSignal, "senderId" | "senderName">) => {
      await channelRef.current?.send({
        type: "broadcast",
        event: "call-signal",
        payload: {
          ...signal,
          senderId: currentUser.id,
          senderName: currentUser.display_name,
        } satisfies CallSignal,
      });
    },
    [currentUser.id, currentUser.display_name]
  );

  const createPeerConnection = useCallback(
    (stream: MediaStream, activeMode: CallMode) => {
      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendSignal({ type: "ice", mode: activeMode, candidate: ev.candidate.toJSON() });
        }
      };
      pc.ontrack = (ev) => {
        const [remoteStream] = ev.streams;
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") setPhase("connected");
        else if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          setError("Connection lost. Try calling again.");
        }
      };
      pcRef.current = pc;
      return pc;
    },
    [sendSignal]
  );

  const getMedia = useCallback(
    async (activeMode: CallMode, facing: "user" | "environment" = "user") => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Calling is not supported in this browser.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: activeMode === "video" ? { facingMode: facing } : false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      return stream;
    },
    []
  );

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(`call:${conversationId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on("broadcast", { event: "call-signal" }, async ({ payload }) => {
        const sig = payload as CallSignal;
        if (!sig || sig.senderId === currentUser.id) return;
        if (sig.type === "answer" && sig.sdp && pcRef.current) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          for (const c of pendingIceRef.current) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(c));
          }
          pendingIceRef.current = [];
          setPhase("connected");
        } else if (sig.type === "ice" && sig.candidate) {
          if (pcRef.current?.remoteDescription) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(sig.candidate));
          } else {
            pendingIceRef.current.push(sig.candidate);
          }
        } else if (sig.type === "hangup" || sig.type === "decline") {
          cleanup();
          setPhase("ended");
          setTimeout(onClose, 700);
        }
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED" && !incomingOffer) {
          try {
            const stream = await getMedia(initialMode, "user");
            const pc = createPeerConnection(stream, initialMode);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await sendSignal({ type: "offer", mode: initialMode, sdp: offer });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Microphone/camera permission denied.");
          }
        }
      });

    return () => {
      cleanup();
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    if (phase !== "connected") return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  async function acceptIncoming() {
    if (!incomingOffer) return;
    try {
      setError(null);
      setMode(incomingOffer.mode);
      const stream = await getMedia(incomingOffer.mode, facingMode);
      const pc = createPeerConnection(stream, incomingOffer.mode);
      await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal({ type: "answer", mode: incomingOffer.mode, sdp: answer });
      setPhase("connected");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not access microphone/camera.");
    }
  }

  async function declineIncoming() {
    await sendSignal({ type: "decline", mode });
    cleanup();
    onClose();
  }

  async function hangUp() {
    await sendSignal({ type: "hangup", mode });
    cleanup();
    onClose();
  }

  function toggleMute() {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  }

  function toggleVideo() {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setVideoOff(!track.enabled);
  }

  async function flipCamera() {
    if (mode !== "video") return;
    const nextFacing = facingMode === "user" ? "environment" : "user";
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextFacing } });
      const newTrack = nextStream.getVideoTracks()[0];
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === "video");
      if (sender && newTrack) await sender.replaceTrack(newTrack);
      const oldTrack = localStreamRef.current?.getVideoTracks()[0];
      if (oldTrack) {
        oldTrack.stop();
        localStreamRef.current?.removeTrack(oldTrack);
      }
      localStreamRef.current?.addTrack(newTrack);
      if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      setFacingMode(nextFacing);
    } catch {
      setError("Could not switch camera.");
    }
  }

  return (
    <div
      className="safe-top safe-bottom fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#0c1417]/95 p-6 text-white backdrop-blur-md"
      role="dialog"
      aria-modal="true"
    >
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      {mode === "video" && (
        <video ref={remoteVideoRef} autoPlay playsInline className="absolute inset-0 h-full w-full object-cover" />
      )}
      {mode === "video" && phase !== "incoming" && (
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className="absolute right-4 top-16 z-20 h-36 w-24 rounded-2xl border border-white/25 bg-black object-cover shadow-xl"
        />
      )}

      {/* Animated ringing popup card */}
      <div className="relative z-10 mt-14 flex flex-col items-center text-center">
        {(mode === "audio" || phase !== "connected") && (
          <div className="relative flex items-center justify-center">
            {(phase === "incoming" || phase === "calling") && (
              <>
                <span className="absolute h-28 w-28 animate-ping rounded-full bg-emerald-400/25 [animation-duration:1800ms]" />
                <span className="absolute h-36 w-36 animate-ping rounded-full bg-emerald-400/15 [animation-delay:400ms] [animation-duration:1800ms]" />
              </>
            )}
            <Avatar src={peer.avatar_url} name={peer.display_name} size="xl" className="relative z-10 ring-4 ring-white/20" />
          </div>
        )}
        <h2 className="mt-6 text-2xl font-semibold tracking-tight">{peer.display_name}</h2>
        <p className="mt-1 text-sm text-white/75">
          {phase === "calling" && (mode === "video" ? "Video calling…" : "Calling…")}
          {phase === "incoming" && (mode === "video" ? "Incoming video call…" : "Incoming voice call…")}
          {phase === "connected" && formatDuration(elapsed)}
          {phase === "ended" && "Call ended"}
        </p>
        {error && (
          <p className="mt-3 max-w-xs rounded-xl bg-red-500/20 px-3 py-1.5 text-xs text-red-200">{error}</p>
        )}
      </div>

      <div className="relative z-10 mb-8 flex items-center gap-5">
        {phase === "incoming" ? (
          <>
            <Button type="button" variant="destructive" size="icon" onClick={declineIncoming} className="h-16 w-16 rounded-full shadow-lg" aria-label="Decline call">
              <PhoneOff className="h-7 w-7" />
            </Button>
            <Button type="button" size="icon" onClick={acceptIncoming} className="h-16 w-16 animate-bounce rounded-full bg-emerald-500 text-white shadow-lg hover:bg-emerald-600" aria-label="Accept call">
              {mode === "video" ? <Video className="h-7 w-7" /> : <Phone className="h-7 w-7" />}
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" size="icon" onClick={toggleMute} className="h-12 w-12 rounded-full bg-white/15 text-white hover:bg-white/25" aria-label={muted ? "Unmute" : "Mute"}>
              {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </Button>
            {mode === "video" && (
              <>
                <Button type="button" variant="ghost" size="icon" onClick={toggleVideo} className="h-12 w-12 rounded-full bg-white/15 text-white hover:bg-white/25" aria-label={videoOff ? "Turn camera on" : "Turn camera off"}>
                  {videoOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                </Button>
                <Button type="button" variant="ghost" size="icon" onClick={flipCamera} className="h-12 w-12 rounded-full bg-white/15 text-white hover:bg-white/25" aria-label="Switch camera">
                  <RefreshCw className="h-5 w-5" />
                </Button>
              </>
            )}
            <Button type="button" variant="destructive" size="icon" onClick={hangUp} className="h-14 w-14 rounded-full shadow-lg" aria-label="End call">
              <PhoneOff className="h-6 w-6" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}