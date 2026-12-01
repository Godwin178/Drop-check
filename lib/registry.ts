import data from "../data/airdrops.json";

export type Chain = "solana" | "base";

export interface AirdropEntry {
  chain: Chain;
  project: string;
  tokenSymbol: string;
  /** Solana mint address (base58) or Base contract address (0x…). */
  mintOrContract: string;
  status: "open" | "closed";
  /** Official project site only, or null when not fully certain. */
  claimUrl: string | null;
  deadline: string | null;
  note: string;
  /** Verified on-chain decimals for the token. */
  decimals: number;
}

export const AIRDROPS: AirdropEntry[] = (data.airdrops as AirdropEntry[]).map(
  (e) => ({
    ...e,
    // Normalise Base contracts to lowercase for matching.
    mintOrContract:
      e.chain === "base" ? e.mintOrContract.toLowerCase() : e.mintOrContract,
  })
);

export function registryFor(chain: Chain): AirdropEntry[] {
  return AIRDROPS.filter((e) => e.chain === chain);
}

export function openClaims(chain: Chain): AirdropEntry[] {
  return registryFor(chain).filter((e) => e.status === "open");
}
