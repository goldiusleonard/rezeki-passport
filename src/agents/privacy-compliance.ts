import { appConfig } from "@/config";

export function applyCompliance(text: string): string {
  let out = text;
  for (const [banned, replacement] of Object.entries(
    appConfig.compliance.rewriteMap,
  )) {
    const re = new RegExp(banned.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    out = out.replace(re, replacement);
  }
  return out;
}

export function assertCompliant(text: string): {
  ok: boolean;
  hits: string[];
  rewritten: string;
} {
  const lower = text.toLowerCase();
  const hits = appConfig.compliance.bannedPhrases.filter((p) =>
    lower.includes(p.toLowerCase()),
  );
  return {
    ok: hits.length === 0,
    hits,
    rewritten: applyCompliance(text),
  };
}
