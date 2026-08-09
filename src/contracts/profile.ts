import { z } from "zod";

export const profileSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(120),
  language: z.enum(["BM", "EN"]),
  location: z.string().max(120).nullable().optional(),
  work_types: z.array(z.string()).default([]),
  goal: z.string().nullable().optional(),
  passport_number: z.string().regex(/^RZK-\d{4}-\d{6}$/).optional(),
  created_at: z.string(),
});

export const profilePatchSchema = profileSchema.pick({
  language: true, location: true, work_types: true, goal: true,
}).partial().strict();

export type Profile = z.infer<typeof profileSchema>;
