import { env } from "./env";

export const agentsSettings = {
  useMocks: env.USE_MOCKS,
  enableVisionLlm: env.enableVisionLlm,
  visionModel: env.GEMINI_MODEL,
  duplicateWindowDays: 1,
  descriptionSimilarityThreshold: 0.55,
  confidenceWeights: {
    screenshot: 0.91,
    csv: 0.82,
    manual: 0.7,
    matchedDuplicatePenalty: 0.25,
  },
} as const;
