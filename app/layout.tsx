import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rezeki Passport",
  description: "A financial passport for Malaysian gig workers to prove their income to landlords, banks, and lenders.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className="font-sans antialiased">{children}</body></html>;
}
