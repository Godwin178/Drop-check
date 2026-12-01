import { fetchJson } from "./http";
import type { Holding, HoldingsMap } from "./match";
import type { AirdropEntry } from "./registry";

const SOLANA_RPC = "https://api.mainnet-beta.solana.com";
const BASE_RPC = "https://mainnet.base.org";
const BASE_BLOCKSCOUT = "https://base.blockscout.com";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

// ---------------------------------------------------------------- Solana

interface SolanaRpcResponse<T> {
  result?: T;
  error?: { message?: string };
}

async function solanaRpc<T>(method: string, params: unknown[]): Promise<T> {
  const j = await fetchJson<SolanaRpcResponse<T>>(SOLANA_RPC, 15000, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (j.error) throw new Error(`Solana RPC ${method}: ${j.error.message || "error"}`);
  return j.result as T;
}

interface ParsedTokenAccount {
  account: {
    data: {
      parsed: {
        info: {
          mint: string;
          tokenAmount: { amount: string; decimals: number; uiAmount: number | null };
        };
      };
    };
  };
}

export interface SolanaWallet {
  nativeSol: number;
  holdings: HoldingsMap;
}

export async function fetchSolanaWallet(address: string): Promise<SolanaWallet> {
  const holdings: HoldingsMap = new Map();
  const [balance, ...tokenResults] = await Promise.all([
    solanaRpc<{ value: number }>("getBalance", [address]),
    ...[TOKEN_PROGRAM, TOKEN_2022_PROGRAM].map((programId) =>
      solanaRpc<{ value: ParsedTokenAccount[] }>("getTokenAccountsByOwner", [
        address,
        { programId },
        { encoding: "jsonParsed" },
      ]).catch(() => ({ value: [] as ParsedTokenAccount[] }))
    ),
  ]);

  for (const res of tokenResults) {
    for (const acct of res.value || []) {
      const info = acct.account?.data?.parsed?.info;
      if (!info?.mint || !info.tokenAmount) continue;
      const { amount, decimals } = info.tokenAmount;
      const uiAmount =
        info.tokenAmount.uiAmount ??
        Number(BigInt(amount)) / 10 ** decimals;
      const existing = holdings.get(info.mint);
      if (existing) {
        // Same mint can appear in several accounts — sum raw amounts.
        const summed = BigInt(existing.raw) + BigInt(amount);
        holdings.set(info.mint, {
          raw: summed.toString(),
          decimals,
          uiAmount: Number(summed) / 10 ** decimals,
        });
      } else {
        holdings.set(info.mint, { raw: amount, decimals, uiAmount });
      }
    }
  }
  return { nativeSol: (balance?.value ?? 0) / 1e9, holdings };
}

// ---------------------------------------------------------------- Base

interface BlockscoutTokenBalance {
  token?: { address_hash?: string; address?: string; decimals?: string | number; symbol?: string };
  value?: string;
}

async function fetchBaseViaBlockscout(address: string): Promise<HoldingsMap> {
  const items = await fetchJson<BlockscoutTokenBalance[]>(
    `${BASE_BLOCKSCOUT}/api/v2/addresses/${address}/token-balances`,
    7000
  );
  if (!Array.isArray(items)) throw new Error("Unexpected Blockscout response");
  const holdings: HoldingsMap = new Map();
  for (const item of items) {
    const contract = (item.token?.address_hash || item.token?.address || "").toLowerCase();
    const raw = item.value;
    if (!contract || raw == null) continue;
    const decimals = Number(item.token?.decimals ?? 18);
    holdings.set(contract, {
      raw: String(raw),
      decimals,
      uiAmount: Number(BigInt(String(raw))) / 10 ** decimals,
    });
  }
  return holdings;
}

interface JsonRpcCall {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params: unknown[];
}

async function fetchBaseViaRpc(
  address: string,
  registry: AirdropEntry[]
): Promise<HoldingsMap> {
  // balanceOf(address) for every registry contract, in one batched request.
  const padded = address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const calls: JsonRpcCall[] = registry.map((e, i) => ({
    jsonrpc: "2.0",
    id: i,
    method: "eth_call",
    params: [{ to: e.mintOrContract, data: "0x70a08231" + padded }, "latest"],
  }));
  const results = await fetchJson<Array<{ id: number; result?: string; error?: unknown }>>(
    BASE_RPC,
    15000,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(calls),
    }
  );
  if (!Array.isArray(results)) throw new Error("Unexpected Base RPC response");
  const holdings: HoldingsMap = new Map();
  for (const r of results) {
    const entry = registry[r.id];
    if (!entry || !r.result || r.result === "0x") continue;
    const raw = BigInt(r.result).toString();
    if (raw === "0") continue;
    holdings.set(entry.mintOrContract.toLowerCase(), {
      raw,
      decimals: entry.decimals,
      uiAmount: Number(BigInt(raw)) / 10 ** entry.decimals,
    } as Holding);
  }
  return holdings;
}

async function fetchBaseNativeEth(address: string): Promise<number> {
  const j = await fetchJson<{ result?: string }>(BASE_RPC, 10000, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_getBalance",
      params: [address, "latest"],
    }),
  });
  return j.result ? Number(BigInt(j.result)) / 1e18 : 0;
}

export interface BaseWallet {
  nativeEth: number;
  holdings: HoldingsMap;
  source: "blockscout" | "base-rpc-fallback";
}

export async function fetchBaseWallet(
  address: string,
  registry: AirdropEntry[]
): Promise<BaseWallet> {
  const nativeEth = await fetchBaseNativeEth(address).catch(() => 0);
  try {
    const holdings = await fetchBaseViaBlockscout(address);
    return { nativeEth, holdings, source: "blockscout" };
  } catch {
    // Blockscout does not answer from every network (Cloudflare) — fall back
    // to direct eth_call balanceOf checks for the registry tokens.
    const holdings = await fetchBaseViaRpc(address, registry);
    return { nativeEth, holdings, source: "base-rpc-fallback" };
  }
}
