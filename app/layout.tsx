import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DropCheck — Solana & Base Airdrop Checker",
  description:
    "Paste a Solana or Base wallet address and see which well-known airdrop tokens it actually holds. Free, read-only, no seed phrase, ever.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="container">
            <div className="brand">🪂 DropCheck</div>
            <p className="tagline">
              Solana &amp; Base airdrop checker — see what a wallet really
              received.
            </p>
          </div>
        </header>
        <main className="container">{children}</main>
        <footer className="site-footer">
          <div className="container muted">
            <p>
              DropCheck reads public chain data only. It never asks for a seed
              phrase or private key. Always claim from official links.
            </p>
            <p>Built by Okhiku Godwin</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
