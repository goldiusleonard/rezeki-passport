#!/usr/bin/env node

/**
 * Smoke-tests the deployed Next.js Route Handlers using a cookie-authenticated
 * disposable account. See README.md for usage.
 */
import { randomUUID } from "node:crypto";

const baseUrl = (process.env.API_BASE_URL ?? "").replace(/\/$/, "");
const email = process.env.API_TEST_EMAIL;
const password = process.env.API_TEST_PASSWORD;
const destructive = process.argv.includes("--allow-destructive");
const testSignup = process.argv.includes("--test-signup");
const cronSecret = process.env.CRON_SECRET;

if (!baseUrl || !email || !password) {
  console.error("Set API_BASE_URL, API_TEST_EMAIL, and API_TEST_PASSWORD.");
  process.exit(1);
}

const cookies = new Map();
const results = [];

function addCookies(response) {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  for (const setCookie of setCookies) {
    const [pair] = setCookie.split(";", 1);
    const separator = pair.indexOf("=");
    if (separator > 0) cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
  }
}

async function request(name, path, options = {}) {
  const headers = new Headers(options.headers);
  if (cookies.size) headers.set("cookie", [...cookies].map(([key, value]) => `${key}=${value}`).join("; "));
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers, redirect: "manual" });
  addCookies(response);
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json") ? await response.json() : await response.arrayBuffer();
  return { name, response, body };
}

function report(result, expected, { optional = false } = {}) {
  const ok = expected.includes(result.response.status);
  const status = ok ? "PASS" : optional ? "SKIP" : "FAIL";
  results.push({ status, name: result.name, code: result.response.status });
  const detail = result.body?.error ? ` — ${result.body.error}` : "";
  console.log(`${status.padEnd(4)} ${String(result.response.status).padStart(3)} ${result.name}${detail}`);
  if (!ok && !optional) throw new Error(`${result.name} returned ${result.response.status}`);
  return result.body;
}

function json(body) {
  return { headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

function futureDate() {
  const value = new Date();
  value.setDate(value.getDate() + 7);
  return value.toISOString().slice(0, 10);
}

async function main() {
  if (testSignup) {
    const [local, domain] = email.split("@");
    const signupEmail = `${local}+api-${Date.now()}@${domain}`;
    const signup = await request("POST /api/auth/signup", "/api/auth/signup", {
      method: "POST",
      ...json({ email: signupEmail, password, name: "API smoke test", language: "EN", work_types: ["other"] }),
    });
    report(signup, [201]);
  }

  report(await request("POST /api/auth/login", "/api/auth/login", { method: "POST", ...json({ email, password }) }), [200]);
  const profile = report(await request("GET /api/profile", "/api/profile"), [200]);
  report(await request("PATCH /api/profile", "/api/profile", { method: "PATCH", ...json({ name: profile.name }) }), [200]);
  report(await request("GET /api/income", "/api/income"), [200]);
  report(await request("GET /api/income?month", `/api/income?month=${futureDate().slice(0, 7)}`), [200]);
  report(await request("GET /api/summary/monthly", "/api/summary/monthly?months=1"), [200]);
  report(await request("GET /api/commitments", `/api/commitments?month=${futureDate().slice(0, 7)}`), [200]);

  const income = report(await request("POST /api/income", "/api/income", {
    method: "POST",
    ...json({ occurred_on: futureDate(), amount: 1.23, source_type: "cash", description: "API smoke test" }),
  }), [201]);
  report(await request("PATCH /api/income/[id]", `/api/income/${income.income_id}`, {
    method: "PATCH", ...json({ description: "API smoke test (updated)" }),
  }), [200]);
  report(await request("DELETE /api/income/[id]", `/api/income/${income.income_id}`, { method: "DELETE" }), [200]);

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLw7wAAAABJRU5ErkJggg==", "base64");
  const form = new FormData();
  form.set("file", new Blob([png], { type: "image/png" }), "api-smoke-test.png");
  const upload = report(await request("POST /api/evidence/upload", "/api/evidence/upload", { method: "POST", body: form }), [201]);
  report(await request("POST /api/extract", "/api/extract", {
    method: "POST",
    ...json({ kind: "income", evidence_path: upload.evidence_path, consent_confirmed: true, consent_policy_version: "vision-extract-v1" }),
  }), [200]);
  report(await request("DELETE /api/evidence/upload", "/api/evidence/upload", {
    method: "DELETE", ...json({ evidence_path: upload.evidence_path }),
  }), [200]);

  report(await request("POST /api/briefing/voice", "/api/briefing/voice", { method: "POST" }), [200], { optional: true });

  if (cronSecret) {
    report(await request("POST /api/evidence/cleanup", "/api/evidence/cleanup", {
      method: "POST", headers: { "x-cron-secret": cronSecret },
    }), [200]);
  } else {
    console.log("SKIP --- POST /api/evidence/cleanup — CRON_SECRET is not set");
  }

  if (destructive) {
    const commitment = report(await request("POST /api/commitments", "/api/commitments", {
      method: "POST",
      ...json({ name: "API smoke test", amount: 2.34, due_date: futureDate(), frequency: "none", proof_image_path: null, category: "other", amount_is_estimate: false, notes: null, client_request_id: randomUUID() }),
    }), [201]);
    report(await request("PATCH /api/commitments/[id]", `/api/commitments/${commitment.commitment_id}`, {
      method: "PATCH", ...json({ notes: "API smoke test (updated)" }),
    }), [200]);
    report(await request("POST /api/commitments/[id]/payments", `/api/commitments/${commitment.commitment_id}/payments`, {
      method: "POST", ...json({ due_date: futureDate(), actual_amount: 2.34 }),
    }), [200]);
    report(await request("DELETE /api/commitments/[id]/payments", `/api/commitments/${commitment.commitment_id}/payments`, {
      method: "DELETE", ...json({ due_date: futureDate() }),
    }), [200]);
    report(await request("DELETE /api/commitments/[id]", `/api/commitments/${commitment.commitment_id}`, { method: "DELETE" }), [200]);
    report(await request("DELETE /api/profile/data", "/api/profile/data", { method: "DELETE" }), [200]);
  } else {
    console.log("SKIP --- Commitment write/payment/archive and DELETE /api/profile/data — pass --allow-destructive with a disposable account");
  }

  report(await request("POST /api/auth/logout", "/api/auth/logout", { method: "POST" }), [200]);
  const failed = results.filter((result) => result.status === "FAIL");
  console.log(`\n${failed.length ? "FAILED" : "Completed"}: ${results.length} checked, ${failed.length} failed.`);
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => {
  console.error(`\nTest run stopped: ${error.message}`);
  process.exitCode = 1;
});
