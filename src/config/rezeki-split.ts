export const rezekiSplitSettings = {
  /** Percentages must sum to 100 for each work-type profile */
  baseByWorkType: {
    delivery_rider: {
      usable_cash: 65,
      emergency_fund: 10,
      maintenance_reserve: 8,
      tax_reserve: 7,
      protection_reminder: 5,
      instalment_buffer: 5,
    },
    weekend_food_seller: {
      usable_cash: 60,
      emergency_fund: 12,
      maintenance_reserve: 6,
      tax_reserve: 10,
      protection_reminder: 5,
      instalment_buffer: 7,
    },
    default: {
      usable_cash: 65,
      emergency_fund: 10,
      maintenance_reserve: 8,
      tax_reserve: 7,
      protection_reminder: 5,
      instalment_buffer: 5,
    },
  },
  /** Percentage-point shifts applied to usable_cash / emergency when risk or volatility rises */
  adjustments: {
    highVolatilityEmergencyBoost: 5,
    yellowRiskEmergencyBoost: 3,
    redRiskEmergencyBoost: 8,
  },
} as const;
