import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Leaguerboard — NA1 Friend Group Kill Steal & Synergy Tracker",
  description:
    "Track League of Legends Kill Steals (<=15% damage share), most kills stolen, KS rate, games played together, and duo synergy.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-hextech-bg text-hextech-goldLight antialiased">
        {children}
      </body>
    </html>
  );
}

