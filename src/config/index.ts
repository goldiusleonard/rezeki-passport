import { agentsSettings } from "./agents";
import { apiSettings } from "./api";
import { appSettings } from "./app";
import { cashflowSettings } from "./cashflow";
import { complianceSettings } from "./compliance";
import { env } from "./env";
import { passportSettings } from "./passport";
import { rezekiSplitSettings } from "./rezeki-split";
import { sessionSettings } from "./session";
import { storageSettings } from "./storage";
import { themeSettings } from "./theme";

export const appConfig = {
  env,
  app: appSettings,
  theme: themeSettings,
  api: apiSettings,
  storage: storageSettings,
  session: sessionSettings,
  agents: agentsSettings,
  cashflow: cashflowSettings,
  rezekiSplit: rezekiSplitSettings,
  passport: passportSettings,
  compliance: complianceSettings,
} as const;

/** Client-safe subset — no service keys */
export const publicConfig = {
  app: appSettings,
  theme: themeSettings,
  api: {
    baseUrl: apiSettings.baseUrl,
    routes: apiSettings.routes,
  },
  agents: {
    useMocks: agentsSettings.useMocks,
  },
  cashflow: cashflowSettings,
  passport: {
    shareModes: passportSettings.shareModes,
    defaultShareMode: passportSettings.defaultShareMode,
    defaultFieldsShared: passportSettings.defaultFieldsShared,
    expiryOptionsDays: passportSettings.expiryOptionsDays,
    defaultExpiryDays: passportSettings.defaultExpiryDays,
    defaultDisclaimer: passportSettings.defaultDisclaimer,
    receiverDisclaimer: passportSettings.receiverDisclaimer,
  },
  storage: {
    maxUploadBytes: storageSettings.maxUploadBytes,
    allowedMimeTypes: storageSettings.allowedMimeTypes,
  },
} as const;

export type AppConfig = typeof appConfig;
