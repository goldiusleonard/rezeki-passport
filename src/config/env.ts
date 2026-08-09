import { z } from "zod";

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional().or(z.literal("")),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().or(z.literal("")),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().or(z.literal("")),
  CRON_SECRET: z.string().optional().or(z.literal("")),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_USE_MOCKS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  USE_MOCKS: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v == null ? undefined : v === "true")),
  GEMINI_API_KEY: z.string().optional().or(z.literal("")),
  GEMINI_MODEL: z.string().default("gemini-3.1-flash-lite"),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
});

export type AppEnv = Omit<z.infer<typeof envSchema>, "USE_MOCKS" | "NEXT_PUBLIC_USE_MOCKS"> & {
  USE_MOCKS: boolean;
  hasSupabase: boolean;
  enableVisionLlm: boolean;
};

function readEnv(): AppEnv {
  const parsed = envSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    CRON_SECRET: process.env.CRON_SECRET ?? "",
    NEXT_PUBLIC_APP_URL:
      process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    NEXT_PUBLIC_USE_MOCKS: process.env.NEXT_PUBLIC_USE_MOCKS ?? "false",
    USE_MOCKS: process.env.USE_MOCKS,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? "",
    GEMINI_MODEL: process.env.GEMINI_MODEL ?? "gemini-3.1-flash-lite",
    NODE_ENV: process.env.NODE_ENV ?? "development",
  });

  if (!parsed.success) {
    throw new Error(
      `Invalid environment: ${parsed.error.issues.map((i) => i.message).join(", ")}`,
    );
  }

  const data = parsed.data;
  const hasSupabase = Boolean(
    data.NEXT_PUBLIC_SUPABASE_URL &&
      data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  const useMocks =
    data.USE_MOCKS !== undefined ? data.USE_MOCKS : data.NEXT_PUBLIC_USE_MOCKS;

  return {
    NEXT_PUBLIC_SUPABASE_URL: data.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: data.SUPABASE_SERVICE_ROLE_KEY,
    CRON_SECRET: data.CRON_SECRET,
    NEXT_PUBLIC_APP_URL: data.NEXT_PUBLIC_APP_URL,
    GEMINI_API_KEY: data.GEMINI_API_KEY,
    GEMINI_MODEL: data.GEMINI_MODEL,
    NODE_ENV: data.NODE_ENV,
    USE_MOCKS: useMocks,
    hasSupabase,
    enableVisionLlm: Boolean(data.GEMINI_API_KEY),
  };
}

export const env = readEnv();
