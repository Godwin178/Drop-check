// Verify Solana airdrop-token candidates ON-CHAIN.
// For each candidate: fetch the mint account, derive the Metaplex metadata PDA,
// fetch it, and parse name/symbol. A candidate only passes if the on-chain
// metadata symbol matches the expected symbol exactly.
// Discovery for unknown mints: DexScreener search (highest-liquidity Solana pair),
// then the same on-chain verification decides.

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const RPC = "https://api.mainnet-beta.solana.com";
const META_PROGRAM = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";

// ---------- base58 ----------
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58decode(s) {
  let n = 0n;
  for (const c of s) {
    const i = B58.indexOf(c);
    if (i < 0) throw new Error("bad base58 char " + c);
    n = n * 58n + BigInt(i);
  }
  let hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const body = n === 0n ? Buffer.alloc(0) : Buffer.from(hex, "hex");
  let zeros = 0;
  while (zeros < s.length && s[zeros] === "1") zeros++;
  return Buffer.concat([Buffer.alloc(zeros), body]);
}
function b58encode(buf) {
  let n = buf.length ? BigInt("0x" + Buffer.from(buf).toString("hex")) : 0n;
  let out = "";
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  let zeros = 0;
  while (zeros < buf.length && buf[zeros] === 0) zeros++;
  return "1".repeat(zeros) + out;
}

// ---------- ed25519 on-curve check (for PDA derivation) ----------
const P = 2n ** 255n - 19n;
function modPow(a, e, m) {
  let r = 1n;
  a %= m;
  while (e > 0n) {
    if (e & 1n) r = (r * a) % m;
    a = (a * a) % m;
    e >>= 1n;
  }
  return r;
}
const D = ((P - 121665n) * modPow(121666n, P - 2n, P)) % P; // -121665/121666 mod p
function isOnCurve(bytes) {
  const y = BigInt("0x" + Buffer.from(bytes).reverse().toString("hex")) & (2n ** 255n - 1n);
  const y2 = (y * y) % P;
  const u = (y2 - 1n + P) % P;
  const v = (D * y2 + 1n) % P;
  if (v === 0n) return false;
  const xx = (u * modPow(v, P - 2n, P)) % P;
  if (xx === 0n) return true;
  return modPow(xx, (P - 1n) / 2n, P) === 1n; // Legendre symbol
}
function findPda(seeds, programId) {
  const prog = b58decode(programId);
  for (let bump = 255; bump >= 0; bump--) {
    const hash = createHash("sha256");
    for (const s of seeds) hash.update(s);
    hash.update(Buffer.from([bump]));
    hash.update(prog);
    hash.update(Buffer.from("ProgramDerivedAddress", "utf8"));
    const digest = hash.digest();
    if (!isOnCurve(digest)) return b58encode(digest);
  }
  throw new Error("no PDA found");
}

// ---------- RPC ----------
async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) throw new Error(method + ": " + JSON.stringify(j.error));
  return j.result;
}
async function getAccount(addr) {
  const r = await rpc("getAccountInfo", [addr, { encoding: "base64" }]);
  if (!r || !r.value) return null;
  return Buffer.from(r.value.data[0], "base64");
}
function parseMetadata(buf) {
  let off = 1 + 32 + 32; // key + updateAuthority + mint
  const readStr = () => {
    const len = buf.readUInt32LE(off);
    off += 4;
    const s = buf.subarray(off, off + len).toString("utf8").replace(/\0+$/g, "");
    off += len;
    return s;
  };
  const name = readStr();
  const symbol = readStr();
  return { name, symbol };
}

// ---------- candidates ----------
const KNOWN = [
  { symbol: "JUP", project: "Jupiter", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { symbol: "JTO", project: "Jito", mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL" },
  { symbol: "W", project: "Wormhole", mint: "85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ" },
  { symbol: "TNSR", project: "Tensor", mint: "TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6" },
  { symbol: "MEW", project: "cat in a dogs world", mint: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5" },
  { symbol: "KMNO", project: "Kamino", mint: "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suEa9sS" },
];
const DISCOVER = [
  { symbol: "DRIFT", project: "Drift Protocol" },
  { symbol: "CLOUD", project: "Sanctum" },
  { symbol: "IO", project: "io.net" },
  { symbol: "ZEX", project: "Zeta Markets" },
  { symbol: "DBR", project: "deBridge" },
];

async function discover(symbol) {
  const res = await fetch("https://api.dexscreener.com/latest/dex/search?q=" + encodeURIComponent(symbol));
  const j = await res.json();
  const pairs = (j.pairs || []).filter(
    (p) => p.chainId === "solana" && p.baseToken && p.baseToken.symbol === symbol
  );
  pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
  return pairs[0]?.baseToken?.address || null;
}

async function verify(c) {
  let mint = c.mint;
  let source = "known";
  if (!mint) {
    mint = await discover(c.symbol);
    source = "dexscreener-discovery";
    if (!mint) return { ...c, pass: false, reason: "no DexScreener Solana pair found" };
  }
  const mintAcct = await getAccount(mint);
  if (!mintAcct || mintAcct.length < 82)
    return { ...c, mint, source, pass: false, reason: "mint account missing/short" };
  const decimals = mintAcct[44];
  const pda = findPda(
    [Buffer.from("metadata"), b58decode(META_PROGRAM), b58decode(mint)],
    META_PROGRAM
  );
  const metaAcct = await getAccount(pda);
  if (!metaAcct) return { ...c, mint, source, pass: false, reason: "no Metaplex metadata account" };
  let meta;
  try {
    meta = parseMetadata(metaAcct);
  } catch (e) {
    return { ...c, mint, source, pass: false, reason: "metadata parse failed: " + e.message };
  }
  const pass = meta.symbol === c.symbol;
  return {
    ...c,
    mint,
    source,
    decimals,
    onChainName: meta.name,
    onChainSymbol: meta.symbol,
    pass,
    reason: pass ? "ok" : `symbol mismatch: on-chain "${meta.symbol}"`,
  };
}

const results = [];
for (const c of [...KNOWN, ...DISCOVER]) {
  try {
    const r = await verify(c);
    results.push(r);
    console.log(
      `${r.pass ? "PASS" : "FAIL"}  ${c.symbol.padEnd(6)} mint=${r.mint || "-"}  name="${r.onChainName || "-"}" symbol="${r.onChainSymbol || "-"}" dec=${r.decimals ?? "-"} src=${r.source} ${r.pass ? "" : "(" + r.reason + ")"}`
    );
  } catch (e) {
    results.push({ ...c, pass: false, reason: e.message });
    console.log(`FAIL  ${c.symbol.padEnd(6)} error: ${e.message}`);
  }
}
writeFileSync(new URL("./solana-verified.json", import.meta.url), JSON.stringify(results, null, 2));
console.log("\nWrote scripts/solana-verified.json");
