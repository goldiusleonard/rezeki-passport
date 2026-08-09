/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

"use client";

import React, { useState } from "react";
import { UserProfile } from "../types";
import { syncAuthenticatedUser } from "../data";
import { Shield, Check, Globe } from "lucide-react";

interface LoginSignupProps {
  onAuthSuccess: (user: UserProfile) => void;
  lang: "BM" | "EN";
  setLang: (l: "BM" | "EN") => void;
}

type ApiProfile = {
  id: string;
  name: string;
  language: "BM" | "EN";
  work_types: string[];
  goal?: string | null;
};

async function responseMessage(response: Response, fallback: string) {
  try {
    const body = await response.json() as { error?: string };
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
}

export default function LoginSignup({ onAuthSuccess, lang, setLang }: LoginSignupProps) {
  const [isLogin, setIsLogin] = useState<boolean>(true);
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [name, setName] = useState<string>("");
  const [selectedWorkTypes, setSelectedWorkTypes] = useState<string[]>([]);
  const [goal, setGoal] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hydrateAuthenticatedUser = async (authenticatedEmail: string): Promise<UserProfile> => {
    const response = await fetch("/api/profile", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(await responseMessage(response, "Unable to load your profile"));
    }

    const profile = await response.json() as ApiProfile;
    return syncAuthenticatedUser({
      user_id: profile.id,
      name: profile.name,
      email: authenticatedEmail,
      work_types: profile.work_types,
      preferred_language: profile.language,
      goal: profile.goal ?? "",
    });
  };
  const workTypeOptions = [
    { id: "e-hailing rider", labelBM: "Penunggang E-Hailing", labelEN: "E-Hailing Rider" },
    { id: "food delivery", labelBM: "Penghantar Makanan", labelEN: "Food Delivery" },
    { id: "weekend seller", labelBM: "Peniaga Hujung Minggu", labelEN: "Weekend Seller" },
    { id: "freelance", labelBM: "Pekerja Bebas / Freelance", labelEN: "Freelancer" },
    { id: "other", labelBM: "Lain-lain", labelEN: "Other" }
  ];

  const toggleWorkType = (id: string) => {
    if (selectedWorkTypes.includes(id)) {
      setSelectedWorkTypes(selectedWorkTypes.filter(t => t !== id));
    } else {
      setSelectedWorkTypes([...selectedWorkTypes, id]);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setErrorMsg(lang === "BM" ? "Sila isi emel dan kata laluan." : "Please fill in email and password.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) throw new Error(await responseMessage(response, "Unable to log in"));

      const loggedIn = await hydrateAuthenticatedUser(email);
      onAuthSuccess(loggedIn);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : (lang === "BM" ? "Log masuk gagal." : "Login failed."));
    } finally {
      setLoading(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || !name) {
      setErrorMsg(lang === "BM" ? "Sila isi semua ruangan bertanda bintang (*)" : "Please fill in all starred (*) fields");
      return;
    }

    if (selectedWorkTypes.length === 0) {
      setErrorMsg(
        lang === "BM"
          ? "Sila pilih sekurang-kurangnya satu jenis pekerjaan."
          : "Please select at least one work type."
      );
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          name,
          language: lang,
          work_types: selectedWorkTypes,
          goal: goal || undefined,
        }),
      });
      const result = await response.json() as { error?: string; user?: { id: string }; session?: boolean };
      if (!response.ok || !result.user) {
        throw new Error(result.error || "Unable to create account");
      }
      if (!result.session) {
        setIsLogin(true);
        setErrorMsg(lang === "BM"
          ? "Semak e-mel anda untuk mengesahkan akaun, kemudian log masuk."
          : "Check your email to confirm the account, then log in.");
        return;
      }
      const newUser = await hydrateAuthenticatedUser(email);
      onAuthSuccess(newUser);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : (lang === "BM" ? "Gagal mendaftar. Cuba lagi." : "Failed to register. Try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen paper-texture flex flex-col justify-between p-4 text-brand-navy">
      {/* Language Header bar */}
      <div className="flex justify-end items-center py-2">
        <button
          onClick={() => setLang(lang === "BM" ? "EN" : "BM")}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-brand-gold/40 bg-white/80 hover:bg-white text-xs font-medium text-brand-navy transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-gold shadow-sm"
          id="lang-toggle-btn"
        >
          <Globe className="w-3.5 h-3.5 text-brand-gold" />
          <span>{lang === "BM" ? "BM ↔ EN" : "EN ↔ BM"}</span>
        </button>
      </div>

      {/* Main card */}
      <div className="w-full max-w-md mx-auto my-auto py-6">
        <div className="text-center mb-8">
          {/* Passport Inspired Seal Logo */}
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full border-2 border-brand-gold bg-brand-navy text-brand-gold mb-4 shadow-md relative">
            <Shield className="w-10 h-10" />
            <div className="absolute inset-1.5 border border-dashed border-brand-gold/60 rounded-full"></div>
          </div>
          <h1 className="text-3xl font-official font-bold tracking-tight text-brand-navy uppercase">
            REZEKI PASSPORT
          </h1>
          <p className="text-sm font-sans text-brand-navy/70 mt-1 max-w-xs mx-auto">
            {lang === "BM"
              ? "Pasport kewangan rasmi pekerja gig Malaysia. Buktikan pendapatan anda dengan maruah."
              : "The official financial passport for Malaysian gig workers. Prove your income with dignity."}
          </p>
        </div>

        <div className="passport-card rounded-xl p-6 relative overflow-hidden">
          {/* Subtle gold accent line */}
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-right from-brand-gold via-yellow-400 to-brand-gold"></div>

          <div className="flex justify-around border-b border-brand-gold/20 pb-4 mb-6">
            <button
              onClick={() => {
                setIsLogin(true);
                setErrorMsg(null);
              }}
              className={`pb-2 text-sm font-semibold transition-all relative ${
                isLogin ? "text-brand-gold font-bold" : "text-brand-navy/60"
              }`}
              id="tab-login"
            >
              {lang === "BM" ? "Log Masuk" : "Log In"}
              {isLogin && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-gold"></span>}
            </button>
            <button
              onClick={() => {
                setIsLogin(false);
                setErrorMsg(null);
              }}
              className={`pb-2 text-sm font-semibold transition-all relative ${
                !isLogin ? "text-brand-gold font-bold" : "text-brand-navy/60"
              }`}
              id="tab-signup"
            >
              {lang === "BM" ? "Daftar Akaun" : "Sign Up"}
              {!isLogin && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-gold"></span>}
            </button>
          </div>

          {/* Error display */}
          {errorMsg && (
            <div className="mb-5 p-3 rounded-lg border-l-4 border-brand-red bg-brand-red/10 text-xs font-medium text-brand-red">
              {errorMsg}
            </div>
          )}

          {isLogin ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4" id="login-form">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/80 mb-1.5">
                  {lang === "BM" ? "E-mel *" : "Email Address *"}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@email.com"
                  className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white font-mono text-sm text-brand-navy placeholder:text-brand-navy/30 focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/80 mb-1.5">
                  {lang === "BM" ? "Kata Laluan *" : "Password *"}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white font-mono text-sm text-brand-navy placeholder:text-brand-navy/30 focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 mt-6 rounded-lg bg-brand-navy text-brand-gold hover:bg-brand-navy/95 border border-brand-gold/40 font-bold uppercase tracking-wider text-xs transition-colors flex justify-center items-center gap-2 shadow"
                id="submit-login-btn"
              >
                {loading ? (
                  <span className="inline-block animate-spin rounded-full h-4 w-4 border-2 border-brand-gold border-t-transparent"></span>
                ) : lang === "BM" ? (
                  "LOG MASUK SECARA SELAMAT"
                ) : (
                  "SECURELY LOG IN"
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSignupSubmit} className="space-y-4" id="signup-form">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/80 mb-1.5">
                  {lang === "BM" ? "Nama Penuh (seperti MyKad) *" : "Full Name (as in MyKad) *"}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aiman bin Razali"
                  className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white text-sm text-brand-navy placeholder:text-brand-navy/30 focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/80 mb-1.5">
                  {lang === "BM" ? "E-mel *" : "Email Address *"}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="aiman@gmail.com"
                  className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white font-mono text-sm text-brand-navy placeholder:text-brand-navy/30 focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/80 mb-1.5">
                  {lang === "BM" ? "Kata Laluan *" : "Password *"}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white font-mono text-sm text-brand-navy placeholder:text-brand-navy/30 focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/80 mb-1.5">
                  {lang === "BM" ? "Jenis Kerja Gig (Pilih Semua Berkaitan) *" : "Gig Work Types (Select All Applicable) *"}
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  {workTypeOptions.map((opt) => {
                    const isSelected = selectedWorkTypes.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleWorkType(opt.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all flex items-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? "bg-brand-navy text-brand-gold border-brand-gold/80"
                            : "bg-white text-brand-navy/75 border-brand-gold/20 hover:border-brand-gold/40"
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                        <span>{lang === "BM" ? opt.labelBM : opt.labelEN}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-brand-navy/80 mb-1.5">
                  {lang === "BM" ? "Matlamat Anda (Pilihan)" : "Your Goal (Optional)"}
                </label>
                <input
                  type="text"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder={
                    lang === "BM"
                      ? "Contoh: Mohon sewa rumah di Kampung Baru"
                      : "e.g. Apply for house rental in Kampung Baru"
                  }
                  className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white text-sm text-brand-navy placeholder:text-brand-navy/30 focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 mt-6 rounded-lg bg-brand-navy text-brand-gold hover:bg-brand-navy/95 border border-brand-gold/40 font-bold uppercase tracking-wider text-xs transition-colors flex justify-center items-center gap-2 shadow"
                id="submit-signup-btn"
              >
                {loading ? (
                  <span className="inline-block animate-spin rounded-full h-4 w-4 border-2 border-brand-gold border-t-transparent"></span>
                ) : lang === "BM" ? (
                  "CIPTA PASPORT KAWANGAN SAYA"
                ) : (
                  "CREATE MY FINANCIAL PASSPORT"
                )}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Footer warning */}
      <div className="text-center text-[10px] text-brand-navy/60 font-sans max-w-sm mx-auto pt-4 border-t border-brand-gold/10 mt-6">
        🔒 {lang === "BM"
          ? "Kesemua maklumat disulitkan mengikut piawaian keselamatan industri Malaysia."
          : "All information is encrypted in accordance with Malaysian industrial security standards."}
      </div>
    </div>
  );
}
