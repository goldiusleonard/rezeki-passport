import { z } from "zod";

export const languageSchema = z.enum(["BM", "EN"]);
export const workTypeSchema = z.enum([
  "delivery_rider",
  "weekend_food_seller",
  "freelance_service",
  "other",
]);
export const goalSchema = z.enum([
  "rental_or_microfinance_discussion",
  "cooperative_membership",
  "personal_tracking",
  "other",
]);

export const userSchema = z.object({
  user_id: z.string(),
  name: z.string().min(1).max(120),
  language: languageSchema,
  location: z.string().max(120).nullable().optional(),
  work_types: z.array(z.string()).default([]),
  goal: z.string().nullable().optional(),
  created_at: z.string(),
});

export const createUserSchema = z.object({
  name: z.string().min(1).max(120),
  language: languageSchema.default("BM"),
  location: z.string().max(120).optional(),
  work_types: z.array(z.string()).min(1),
  goal: z.string().optional(),
});

export type User = z.infer<typeof userSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
