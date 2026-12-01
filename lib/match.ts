import type { AirdropEntry, Chain } from "./registry";
import { formatRawAmount } from "./http";

const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Auto-detect the chain from the address shape. Returns null if neither. */
export function detectChain(address: string): Chain | null {
  const a = address.trim();
  if (EVM_RE.test(a)) return "base";
  if (BASE58_RE.test(a)) return "solana";
  return null;
}

export interface Holding {
  /** Raw integer amount as a decimal string (smallest unit). */
  raw: string;
  decimals: number;
  uiAmount: number;
}

/** Holdings keyed by mint (Solana, exact) or contract (Base, lowercase). */
export type HoldingsMap = Map<string, Holding>;

export interface MatchedAirdrop {
  entry: AirdropEntry;
  raw: string;
  uiAmount: number;
  amountDisplay: string;
}

/**
 * Pure matcher: intersect wallet holdings with registry entries for a chain.
 * Zero balances are ignored. Order follows the registry.
 */
export function matchHoldings(
  holdings: HoldingsMap,
  entries: AirdropEntry[]
): MatchedAirdrop[] {
  // Base addresses are case-insensitive: normalise the holdings keys once
  // so checksummed and lowercase maps both match.
  let lookup = holdings;
  if (entries.length && entries[0].chain === "base") {
    lookup = new Map();
    for (const [k, v] of holdings) lookup.set(k.toLowerCase(), v);
  }
  const out: MatchedAirdrop[] = [];
  for (const entry of entries) {
    const key =
      entry.chain === "base"
        ? entry.mintOrContract.toLowerCase()
        : entry.mintOrContract;
    const h = lookup.get(key);
    if (!h || h.raw === "0" || h.uiAmount <= 0) continue;
    out.push({
      entry,
      raw: h.raw,
      uiAmount: h.uiAmount,
      amountDisplay: formatRawAmount(h.raw, entry.decimals),
    });
  }
  return out;
}
