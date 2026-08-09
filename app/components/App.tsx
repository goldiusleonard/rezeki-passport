/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import { UserProfile } from "../types";
import { getActiveUser, syncAuthenticatedUser } from "../data";
import LoginSignup from "./LoginSignup";
import AppShell from "./AppShell";
import DashboardView from "./DashboardView";
import IncomeView from "./IncomeView";
import CommitmentsView from "./CommitmentsView";
import PassportView from "./PassportView";
import StatementsView from "./StatementsView";
import ProfileView from "./ProfileView";

type ApiProfile = {
  id: string;
  name: string;
  language: "BM" | "EN";
  work_types: string[];
  goal?: string | null;
};

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [currentTab, setCurrentTab] = useState<string>("dashboard");
  const [lang, setLang] = useState<"BM" | "EN">("BM");
  const [triggerIncomeUploadFlag, setTriggerIncomeUploadFlag] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  // The Supabase session is authoritative; local storage only supplies the
  // non-sensitive email used by the legacy shell's display profile.
  useEffect(() => {
    async function loadUser() {
      setLoading(true);
      try {
        const cached = await getActiveUser().catch(() => null);
        const response = await fetch("/api/profile", { cache: "no-store" });
        if (!response.ok) {
          localStorage.removeItem("rezeki_active_user_id");
          setUser(null);
          return;
        }

        const profile = await response.json() as ApiProfile;
        const authenticatedUser = await syncAuthenticatedUser({
          user_id: profile.id,
          name: profile.name,
          email: cached?.user_id === profile.id ? cached.email : "",
          work_types: profile.work_types,
          preferred_language: profile.language,
          goal: profile.goal ?? "",
        });
        setUser(authenticatedUser);
        setLang(authenticatedUser.preferred_language || "BM");
      } catch (err) {
        console.error("Failed to load user", err);
        localStorage.removeItem("rezeki_active_user_id");
        setUser(null);
      } finally {
        setLoading(false);
      }
    }
    void loadUser();
  }, []);

  const handleAuthSuccess = (authenticatedUser: UserProfile) => {
    setUser(authenticatedUser);
    setLang(authenticatedUser.preferred_language || "BM");
    setCurrentTab("dashboard");
  };

  const handleProfileUpdated = useCallback((updatedUser: UserProfile) => {
    setUser(updatedUser);
    setLang(updatedUser.preferred_language || "BM");
    void syncAuthenticatedUser(updatedUser).catch((error) => {
      console.error("Unable to update the local display profile", error);
    });
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (err) {
      console.error("Unable to clear the server session", err);
    } finally {
      localStorage.removeItem("rezeki_active_user_id");
      setUser(null);
      setCurrentTab("dashboard");
    }
  }, []);

  const toggleLanguage = () => {
    const newLang = lang === "BM" ? "EN" : "BM";
    setLang(newLang);
    if (user) {
      const usersList: UserProfile[] = JSON.parse(localStorage.getItem("rezeki_users_list") || "[]");
      const index = usersList.findIndex((item) => item.user_id === user.user_id);
      if (index !== -1) {
        usersList[index].preferred_language = newLang;
        localStorage.setItem("rezeki_users_list", JSON.stringify(usersList));
        setUser({ ...user, preferred_language: newLang });
      }
    }
  };

  const handleTriggerIncomeUpload = () => {
    setTriggerIncomeUploadFlag(true);
    setCurrentTab("income");
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#EFEAE0] flex flex-col justify-center items-center text-brand-navy font-sans gap-3">
        <span className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-brand-gold border-t-transparent" />
        <span className="text-xs font-semibold uppercase tracking-widest font-mono">
          MENYEDIAKAN REZEKI PASSPORT...
        </span>
      </div>
    );
  }

  if (!user) {
    return <LoginSignup lang={lang} setLang={setLang} onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <AppShell
      user={user}
      lang={lang}
      onLanguageToggle={toggleLanguage}
      onLogout={handleLogout}
      currentTab={currentTab}
      onTabChange={(tab) => {
        setCurrentTab(tab);
        if (tab !== "income") setTriggerIncomeUploadFlag(false);
      }}
    >
      {currentTab === "dashboard" && (
        <DashboardView
          user={user}
          lang={lang}
          onTabChange={setCurrentTab}
          onUnauthorized={handleLogout}
          onTriggerIncomeUpload={handleTriggerIncomeUpload}
        />
      )}

      {currentTab === "income" && (
        <IncomeView
          user={user}
          lang={lang}
          showUploadDirectly={triggerIncomeUploadFlag}
          onUploadCompleted={() => setTriggerIncomeUploadFlag(false)}
        />
      )}

      {currentTab === "commitments" && <CommitmentsView lang={lang} onSessionExpired={handleLogout} />}

      {currentTab === "profile" && (
        <ProfileView
          user={user}
          lang={lang}
          onProfileUpdated={handleProfileUpdated}
          onUnauthorized={handleLogout}
          onLogout={handleLogout}
        />
      )}

      {currentTab === "passport" && (
        <PassportView
          user={user}
          lang={lang}
        />
      )}

      {currentTab === "statements" && (
        <StatementsView
          user={user}
          lang={lang}
          onSessionExpired={handleLogout}
        />
      )}
    </AppShell>
  );
}
