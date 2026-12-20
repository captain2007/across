import imageCompression from "browser-image-compression";

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
export const ALLOWED_AUDIO_TYPES = [
  "audio/mpeg",
  "audio/mp4",
  "audio/aac",
  "audio/webm",
  "audio/ogg",
];

export const MAX_IMAGE_BYTES =
  Number(process.env.NEXT_PUBLIC_MAX_IMAGE_MB ?? 10) * 1024 * 1024;
export const MAX_VIDEO_BYTES =
  Number(process.env.NEXT_PUBLIC_MAX_VIDEO_MB ?? 50) * 1024 * 1024;
export const MAX_AUDIO_BYTES =
  Number(process.env.NEXT_PUBLIC_MAX_AUDIO_MB ?? 15) * 1024 * 1024;

export function validateMediaFile(
  file: File,
  kind: "image" | "video" | "voice"
): { valid: boolean; error?: string } {
  if (kind === "image") {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return { valid: false, error: "Supported image formats: JPG, PNG, WEBP." };
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return {
        valid: false,
        error: `Image must be smaller than ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB.`,
      };
    }
  } else if (kind === "video") {
    if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
      return { valid: false, error: "Supported video formats: MP4, MOV, WEBM." };
    }
    if (file.size > MAX_VIDEO_BYTES) {
      return {
        valid: false,
        error: `Video must be smaller than ${Math.round(MAX_VIDEO_BYTES / 1024 / 1024)} MB.`,
      };
    }
  } else {
    const baseMime = file.type.split(";")[0];
    if (!ALLOWED_AUDIO_TYPES.includes(baseMime)) {
      return { valid: false, error: "Supported audio formats: MP3, M4A, AAC, WEBM, OGG." };
    }
    if (file.size > MAX_AUDIO_BYTES) {
      return {
        valid: false,
        error: `Voice message must be smaller than ${Math.round(MAX_AUDIO_BYTES / 1024 / 1024)} MB.`,
      };
    }
  }
  return { valid: true };
}

export async function compressImageIfNeeded(file: File): Promise<File> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type) || file.size <= 450 * 1024) {
    return file;
  }
  try {
    const compressed = await imageCompression(file, {
      maxSizeMB: 1.5,
      maxWidthOrHeight: 1920,
      useWebWorker: true,
    });
    return new File([compressed], file.name, { type: compressed.type || file.type });
  } catch {
    return file;
  }
}

export function getSupportedAudioMimeType(): string {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return "";
  }
  // iOS Safari prefers audio/mp4; Chrome/Firefox prefer audio/webm
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/aac",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}
