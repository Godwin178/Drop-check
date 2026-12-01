import { NextRequest, NextResponse } from "next/server";
import { detectChain, matchHoldings } from "@/lib/match";
import { fetchBaseWallet, fetchSolanaWallet } from "@/lib/chains";
import { getBasePrices, getSolanaPrices } from "@/lib/prices";
import { openClaims, registryFor } from "@/lib/registry";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let address = "";
  try {
    const body = await req.json();
    address = String(body?.address || "").trim();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400 }
    );
  }

  const chain = detectChain(address);
  if (!chain) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "That does not look like a Solana or Base address. Paste a Solana wallet (base58) or a Base/EVM wallet (0x…).",
      },
      { status: 400 }
    );
  }

  const entries = registryFor(chain);

  try {
    let nativeSymbol: "SOL" | "ETH";
    let nativeAmount: number;
    let holdings;
    let holdingsSource: string;

    if (chain === "solana") {
      const w = await fetchSolanaWallet(address);
      nativeSymbol = "SOL";
      nativeAmount = w.nativeSol;
      holdings = w.holdings;
      holdingsSource = "solana-rpc";
    } else {
      const w = await fetchBaseWallet(address, entries);
      nativeSymbol = "ETH";
      nativeAmount = w.nativeEth;
      holdings = w.holdings;
      holdingsSource = w.source;
    }

    const matched = matchHoldings(holdings, entries);

    // Best-effort prices for the matched tokens only.
    const priceMap =
      chain === "solana"
        ? await getSolanaPrices(matched.map((m) => m.entry.mintOrContract))
        : await getBasePrices(matched.map((m) => m.entry.mintOrContract));

    let totalUsd = 0;
    let anyPrice = false;
    const received = matched.map((m) => {
      const price = priceMap.get(
        chain === "base"
          ? m.entry.mintOrContract.toLowerCase()
          : m.entry.mintOrContract
      );
      const usdValue = price != null ? m.uiAmount * price : null;
      if (usdValue != null) {
        totalUsd += usdValue;
        anyPrice = true;
      }
      return {
        project: m.entry.project,
        tokenSymbol: m.entry.tokenSymbol,
        amount: m.amountDisplay,
        uiAmount: m.uiAmount,
        usdValue,
        status: m.entry.status,
        claimUrl: m.entry.claimUrl,
        note: m.entry.note,
      };
    });

    return NextResponse.json({
      ok: true,
      chain,
      address,
      native: { symbol: nativeSymbol, amount: nativeAmount },
      programsChecked: entries.length,
      holdingsScanned: holdings.size,
      holdingsSource,
      received,
      totalUsd: anyPrice ? totalUsd : null,
      openClaims: openClaims(chain).map((e) => ({
        project: e.project,
        tokenSymbol: e.tokenSymbol,
        claimUrl: e.claimUrl,
        deadline: e.deadline,
        note: e.note,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Could not read this wallet from public chain data right now. Please try again in a moment. (" +
          (err instanceof Error ? err.message : "unknown error") +
          ")",
      },
      { status: 502 }
    );
  }
}
