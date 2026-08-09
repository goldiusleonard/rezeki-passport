export const sessionSettings = {
  cookieName: "rezeki_user_id",
  maxAgeSeconds: 60 * 60 * 24 * 14,
  sameSite: "lax" as const,
  httpOnly: true,
  path: "/",
} as const;
