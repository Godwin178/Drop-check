"use client";

import { useState } from "react";
import { formatUsd } from "@/lib/http";

interface ReceivedItem {
  project: string;
  tokenSymbol: string;
  amount: string;
  uiAmount: number;
  usdValue: number | null;
  status: "open" | "closed";
  claimUrl: string | null;
  note: string;
}

interface OpenClaim {
  project: string;
  tokenSymbol: string;
  claimUrl: string | null;
  deadline: string | null;
  note: string;
}

interface CheckResult {
  ok: true;
  chain: "solana" | "base";
  address: string;
  native: { symbol: string; amount: number };
  programsChecked: number;
  holdingsScanned: number;
  holdingsSource: string;
  received: ReceivedItem[];
  totalUsd: number | null;
  openClaims: OpenClaim[];
}

export default function Home() {
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
      });
      const j = await res.json();
      if (!j.ok) {
        setError(j.error || "Something went wrong.");
      } else {
        setResult(j as CheckResult);
      }
    } catch {
      setError("Network error — please try again.");
    } finally {
      setLoading(false);
    }
  }

  const chainName = result?.chain === "solana" ? "Solana" : "Base";

  return (
    <>
      <section className="card">
        <h1>Did this wallet get the drop?</h1>
        <p className="muted">
          Paste any <strong>Solana</strong> or <strong>Base</strong> wallet
          address. DropCheck reads its real token balances from public chain
          data and matches them against a hand-verified registry of
          well-known airdrops.
        </p>
        <div className="banner">
          🔒 DropCheck reads public chain data only. It never asks for a seed
          phrase or private key. Always claim from official links.
        </div>
        <form onSubmit={onSubmit} className="check-form">
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Paste a Solana or Base (0x…) wallet address"
            aria-label="Wallet address"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" disabled={loading || !address.trim()}>
            {loading ? "Checking…" : "Check wallet"}
          </button>
        </form>
        {error && <p className="error">{error}</p>}
      </section>

      {result && (
        <>
          <section className="card">
            <h2>Summary</h2>
            <p className="summary-line">
              Checked <strong>{result.programsChecked}</strong> airdrop
              programs on {chainName}. This wallet holds{" "}
              <strong>{result.received.length}</strong> of them
              {result.totalUsd != null && (
                <>
                  {" "}
                  — received tokens worth about{" "}
                  <strong>{formatUsd(result.totalUsd)}</strong> at current
                  prices
                </>
              )}
              .
            </p>
            <p className="muted small">
              Address: <code>{result.address}</code>
              <br />
              Native balance: {result.native.amount.toLocaleString("en-US", { maximumFractionDigits: 6 })}{" "}
              {result.native.symbol} · Token accounts scanned:{" "}
              {result.holdingsScanned}
              {result.chain === "base" &&
                result.holdingsSource === "base-rpc-fallback" && (
                  <> · Base balances read by direct on-chain balance checks</>
                )}
            </p>
          </section>

          <section className="card">
            <h2>Airdrops received</h2>
            {result.received.length === 0 ? (
              <p className="muted">
                None of the {result.programsChecked} registry airdrop tokens
                were found in this wallet. That means it did not receive (or
                no longer holds) those drops — it may still have received
                airdrops that are not in the registry yet.
              </p>
            ) : (
              <div className="drop-list">
                {result.received.map((r) => (
                  <article className="drop-item" key={r.tokenSymbol + r.project}>
                    <div className="drop-head">
                      <span className="drop-project">
                        {r.project} <span className="sym">{r.tokenSymbol}</span>
                      </span>
                      <span className="drop-amount">
                        {r.amount} {r.tokenSymbol}
                        {r.usdValue != null && (
                          <span className="usd"> ≈ {formatUsd(r.usdValue)}</span>
                        )}
                      </span>
                    </div>
                    <p className="muted small">{r.note}</p>
                    {r.claimUrl && (
                      <p className="small">
                        Official site:{" "}
                        <a href={r.claimUrl} target="_blank" rel="noreferrer">
                          {r.claimUrl.replace(/^https?:\/\//, "")}
                        </a>
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2>Claim windows open now</h2>
            {result.openClaims.length === 0 ? (
              <p className="muted">
                No registry claim windows on {chainName} are currently marked
                open. Claim statuses change — verify and claim only on the
                official page of each project.
              </p>
            ) : (
              <div className="drop-list">
                {result.openClaims.map((c) => (
                  <article className="drop-item" key={c.tokenSymbol + c.project}>
                    <div className="drop-head">
                      <span className="drop-project">
                        {c.project} <span className="sym">{c.tokenSymbol}</span>
                      </span>
                      {c.deadline && (
                        <span className="drop-amount">Deadline: {c.deadline}</span>
                      )}
                    </div>
                    <p className="muted small">{c.note}</p>
                    {c.claimUrl && (
                      <p className="small">
                        Verify and claim only on the official page:{" "}
                        <a href={c.claimUrl} target="_blank" rel="noreferrer">
                          {c.claimUrl.replace(/^https?:\/\//, "")}
                        </a>
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <section className="card">
        <h2>How it works</h2>
        <ul className="muted how">
          <li>
            Solana balances come from the public Solana RPC; Base balances
            from the Base explorer API, with a direct on-chain fallback.
          </li>
          <li>
            Every token in the registry was verified on-chain (mint/contract,
            name, symbol and decimals) before being included — look-alike
            tokens are excluded.
          </li>
          <li>
            Holding an airdrop token means the wallet received it or bought
            it later; DropCheck cannot tell the two apart, and prices are
            estimates that can move.
          </li>
        </ul>
      </section>
    </>
  );
}
