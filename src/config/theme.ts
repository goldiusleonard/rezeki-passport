/** Brand / risk / chart tokens — mirrored in app/globals.css */
export const themeSettings = {
  brand: {
    primary: "oklch(0.42 0.08 195)",
    primaryForeground: "oklch(0.99 0.01 195)",
    ink: "oklch(0.22 0.03 210)",
  },
  risk: {
    green: "oklch(0.55 0.12 155)",
    yellow: "oklch(0.72 0.14 85)",
    red: "oklch(0.55 0.18 25)",
  },
  chart: [
    "oklch(0.45 0.09 195)",
    "oklch(0.58 0.1 160)",
    "oklch(0.7 0.12 85)",
    "oklch(0.55 0.08 250)",
    "oklch(0.5 0.1 30)",
  ],
  contentMaxWidth: "42rem",
} as const;
