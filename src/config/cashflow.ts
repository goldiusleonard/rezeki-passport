export const cashflowSettings = {
  defaultHorizonDays: 14,
  allowedHorizons: [7, 14, 30] as const,
  /** Shortfall as % of commitments — below greenMax → green, below yellowMax → yellow, else red */
  riskThresholds: {
    greenMaxShortfall: 0,
    yellowMaxShortfall: 200,
  },
  reserveDays: 7,
} as const;
