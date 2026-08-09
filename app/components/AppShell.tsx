/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

"use client";

import React from "react";
import { UserProfile } from "../types";
import { TRANSLATIONS } from "../data";
import {
  LayoutDashboard,
  Coins,
  ReceiptText,
  Contact,
  FileText,
  LogOut,
  Globe
} from "lucide-react";

interface AppShellProps {
  user: UserProfile;
  lang: "BM" | "EN";
  onLanguageToggle: () => void;
  onLogout: () => void;
  currentTab: string;
  onTabChange: (tab: string) => void;
  children: React.ReactNode;
}

export default function AppShell({
  user,
  lang,
  onLanguageToggle,
  onLogout,
  currentTab,
  onTabChange,
  children
}: AppShellProps) {
  const t = TRANSLATIONS[lang];
  const navItems = [
    { id: "dashboard", label: t.dashboard, icon: LayoutDashboard },
    { id: "income", label: lang === "EN" ? "Income" : t.income, icon: Coins },
    { id: "commitments", label: lang === "EN" ? "Commitment" : t.commitments, icon: ReceiptText },
    { id: "statements", label: t.statements, icon: FileText },
    { id: "passport", label: t.passport, icon: Contact },
  ];

  const getInitials = (n: string) => {
    return n.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase() || "U";
  };

  return (
    <div className="min-h-screen bg-[#EFEAE0] text-brand-navy font-sans flex flex-col pb-20 md:pb-0">
      
      {/* Top bar for Desktop, also serves as branding bar on mobile */}
      <header className="sticky top-0 z-40 bg-[#16233F] text-white border-b border-brand-gold/30 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          
          {/* Logo Branding */}
          <div className="flex items-center gap-3 shrink-0">
            <img src="/icon.svg" alt="Rezeki Passport" className="size-8 rounded-full shrink-0" />
            <div className="hidden sm:block">
              <span className="font-official font-bold text-sm sm:text-base tracking-wider text-brand-gold uppercase block whitespace-nowrap">
                REZEKI PASSPORT
              </span>
              <span className="text-[9px] text-[#EFEAE0]/60 tracking-wider block -mt-1 font-mono uppercase whitespace-nowrap">
                {lang === "BM" ? "Dokumentasi Kewangan Gig" : "Gig Financial Documentation"}
              </span>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden min-[900px]:flex flex-1 min-w-0 justify-center space-x-1" aria-label="Desktop navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onTabChange(item.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all duration-150 border-b-2 ${
                    isActive
                      ? "text-brand-gold border-brand-gold bg-white/5"
                      : "text-[#EFEAE0]/80 border-transparent hover:text-white hover:bg-white/5"
                  }`}
                  id={`nav-desktop-${item.id}`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Icon navigation keeps the header compact on laptops and tablets. */}
          <nav className="hidden md:max-[899px]:flex items-center gap-1" aria-label="Compact navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onTabChange(item.id)}
                  className={`size-9 flex items-center justify-center rounded-lg transition-all border ${
                    isActive
                      ? "text-brand-gold border-brand-gold/60 bg-white/5"
                      : "text-[#EFEAE0]/75 border-transparent hover:text-white hover:bg-white/5"
                  }`}
                  aria-label={item.label}
                  title={item.label}
                  id={`nav-compact-${item.id}`}
                >
                  <Icon className="size-4" />
                </button>
              );
            })}
          </nav>

          {/* Actions & Active Profile Info */}
          <div className="flex items-center gap-2.5 shrink-0">
            {/* Quick Language Toggle */}
            <button
              onClick={onLanguageToggle}
              className="p-1.5 rounded-lg border border-brand-gold/20 text-[#EFEAE0]/90 hover:text-white hover:bg-white/5 text-xs flex items-center gap-1 transition-colors"
              title="Tukar Bahasa / Change Language"
              id="language-switch-appshell"
            >
              <Globe className="w-4 h-4 text-brand-gold" />
              <span className="font-mono text-[10px] font-bold">{lang}</span>
            </button>

            {/* Profile shortcut */}
            <button
              type="button"
              onClick={() => onTabChange("profile")}
              className="flex items-center gap-2 pl-2 border-l border-brand-gold/20 transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
              title={lang === "BM" ? "Buka profil" : "Open profile"}
              aria-label={lang === "BM" ? "Buka profil" : "Open profile"}
              aria-current={currentTab === "profile" ? "page" : undefined}
              id="profile-shortcut-appshell"
            >
              <div className="w-8 h-8 rounded-full bg-brand-gold text-brand-navy font-bold text-xs flex items-center justify-center font-mono">
                {getInitials(user.name)}
              </div>
              <div className="text-left text-xs max-w-[80px] hidden 2xl:block">
                <p className="font-semibold truncate">{user.name}</p>
                <p className="text-[10px] opacity-70 truncate font-mono">{user.email}</p>
              </div>
            </button>

            {/* Logout */}
            <button
              onClick={onLogout}
              className="p-1.5 rounded-lg text-[#EFEAE0]/80 hover:text-brand-red hover:bg-brand-red/10 transition-colors"
              title={t.logout}
              id="logout-button-appshell"
            >
              <LogOut className="w-4.5 h-4.5" />
            </button>
          </div>

        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        <div className="animate-fade-in">
          {children}
        </div>
      </main>

      {/* Bottom Nav bar for Mobile Devices */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#16233F] border-t border-brand-gold/30 shadow-[0_-4px_12px_rgba(22,35,63,0.15)] flex justify-around items-center h-16 px-2" aria-label="Mobile navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-[10px] font-semibold transition-all relative ${
                isActive
                  ? "text-brand-gold scale-105"
                  : "text-[#EFEAE0]/60 hover:text-white"
              }`}
              id={`nav-mobile-${item.id}`}
            >
              {/* Highlight bar above active item */}
              {isActive && (
                <span className="absolute top-0 w-8 h-1 bg-brand-gold rounded-b-full"></span>
              )}
              <Icon className="w-5 h-5 mb-1" />
              <span className="truncate max-w-[75px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

    </div>
  );
}
