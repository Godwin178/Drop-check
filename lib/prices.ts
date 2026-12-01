import { fetchJson } from "./http";

// Best-effort prices. Every function returns an empty map on any failure so
// the UI can simply show amounts without USD values.

/**
 * Solana prices. The documented Jupiter Price v2 endpoint
 * (api.jup.ag/price/v2) was retired by Jupiter (returns 404), so we try it
 * first for compatibility and fall back to the live Price v3 API on the
 * lite host, normalising both response shapes.
 */
export async function getSolanaPrices(
  mints: string[]
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!mints.length) return out;
  const ids = mints.join(",");

  // v2 shape: { data: { "<mint>": { price: "1.23" } } }
  try {
    const j = await fetchJson<{ data?: Record<string, { price?: string }> }>(
      `https://api.jup.ag/price/v2?ids=${encodeURIComponent(ids)}`,
      8000
    );
    for (const [mint, v] of Object.entries(j.data || {})) {
      const p = Number(v?.price);
      if (Number.isFinite(p) && p > 0) out.set(mint, p);
    }
    if (out.size) return out;
  } catch {
    /* fall through to v3 */
  }

  // v3 shape: { "<mint>": { usdPrice: 1.23 } }
  try {
    const j = await fetchJson<Record<string, { usdPrice?: number }>>(
      `https://lite-api.jup.ag/price/v3?ids=${encodeURIComponent(ids)}`,
      8000
    );
    for (const [mint, v] of Object.entries(j || {})) {
      const p = Number(v?.usdPrice);
      if (Number.isFinite(p) && p > 0) out.set(mint, p);
    }
  } catch {
    /* prices are best-effort */
  }
  return out;
}

interface DexPair {
  chainId?: string;
  baseToken?: { address?: string };
  priceUsd?: string;
  liquidity?: { usd?: number };
}

/** Base prices via DexScreener: highest-liquidity Base pair per token. */
export async function getBasePrices(
  contracts: string[]
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!contracts.length) return out;
  try {
    const j = await fetchJson<{ pairs?: DexPair[] }>(
      `https://api.dexscreener.com/latest/dex/tokens/${contracts.join(",")}`,
      8000
    );
    const best = new Map<string, DexPair>();
    for (const pair of j.pairs || []) {
      if (pair.chainId !== "base") continue;
      const addr = pair.baseToken?.address?.toLowerCase();
      if (!addr) continue;
      const prev = best.get(addr);
      if (!prev || (pair.liquidity?.usd || 0) > (prev.liquidity?.usd || 0)) {
        best.set(addr, pair);
      }
    }
    for (const [addr, pair] of best) {
      const p = Number(pair.priceUsd);
      if (Number.isFinite(p) && p > 0) out.set(addr, p);
    }
  } catch {
    /* prices are best-effort */
  }
  return out;
}
