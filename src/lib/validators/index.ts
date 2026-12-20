import { z } from "zod";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9_]{3,24}$/,
    "Username must be 3–24 characters using lowercase letters, numbers, or underscores."
  );

export const registerSchema = z.object({
  username: usernameSchema,
  displayName: z
    .string()
    .trim()
    .min(1, "Display name is required.")
    .max(50, "Display name must be 50 characters or fewer."),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
  country: z.string().trim().min(2).max(10),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export const profileUpdateSchema = z.object({
  username: usernameSchema,
  display_name: z.string().trim().min(1).max(50),
  bio: z.string().trim().max(200),
  country: z.string().trim().min(2).max(10),
  visibility: z.enum(["everyone", "connections", "nobody"]),
});

export const messageRequestSchema = z.object({
  recipient_id: z.string().uuid(),
  intro_message: z.string().trim().max(300).default(""),
});

export const sendMessageSchema = z.object({
  conversation_id: z.string().uuid(),
  type: z.enum(["text", "image", "video", "voice", "system"]).default("text"),
  body: z.string().max(4000).nullable().optional(),
  reply_to_id: z.string().uuid().nullable().optional(),
  forwarded_from_id: z.string().uuid().nullable().optional(),
  client_temp_id: z.string().max(100).optional(),
});

export const signUploadSchema = z.object({
  conversationId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().min(3).max(100),
  fileSizeBytes: z.number().int().positive(),
  mediaKind: z.enum(["image", "video", "voice"]),
});

export const reportSchema = z.object({
  reported_user_id: z.string().uuid().nullable().optional(),
  reported_message_id: z.string().uuid().nullable().optional(),
  conversation_id: z.string().uuid().nullable().optional(),
  reason: z.string().trim().min(3).max(100),
  details: z.string().trim().max(1000).default(""),
});

export const adminUserActionSchema = z.object({
  userId: z.string().uuid(),
  action: z.enum(["suspend", "reactivate", "delete"]),
  reason: z.string().trim().max(300).optional(),
});
