// Verify Base airdrop-token candidates ON-CHAIN via eth_call to mainnet.base.org:
// name() / symbol() / decimals(). Known addresses are verified directly;
// unknown ones are discovered via DexScreener (highest-liquidity Base pair with
// the exact symbol) and then verified the same way. Symbol must match exactly.
import { writeFileSync } from "node:fs";

const RPC = "https://mainnet.base.org";
let rpcId = 1;
async function ethCall(to, data) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method: "eth_call", params: [{ to, data }, "latest"] }),
  });
  const j = await res.json();
  if (j.error) throw new Error(JSON.stringify(j.error));
  return j.result;
}
function decodeString(hex) {
  if (!hex || hex === "0x") return null;
  const buf = Buffer.from(hex.slice(2), "hex");
  if (buf.length >= 64) {
    const off = Number(BigInt("0x" + buf.subarray(0, 32).toString("hex")));
    if (off + 32 <= buf.length) {
      const len = Number(BigInt("0x" + buf.subarray(off, off + 32).toString("hex")));
      if (off + 32 + len <= buf.length)
        return buf.subarray(off + 32, off + 32 + len).toString("utf8").replace(/\0+$/g, "");
    }
  }
  // bytes32 fallback
  return buf.subarray(0, 32).toString("utf8").replace(/\0+$/g, "") || null;
}
async function verify(addr) {
  const [name, symbol, dec] = await Promise.all([
    ethCall(addr, "0x06fdde03").then(decodeString).catch(() => null),
    ethCall(addr, "0x95d89b41").then(decodeString).catch(() => null),
    ethCall(addr, "0x313ce567").then((h) => (h ? Number(BigInt(h)) : null)).catch(() => null),
  ]);
  return { name, symbol, decimals: dec };
}
async function discover(symbol) {
  const res = await fetch("https://api.dexscreener.com/latest/dex/search?q=" + encodeURIComponent(symbol));
  const j = await res.json();
  const byAddr = new Map();
  for (const p of j.pairs || []) {
    if (p.chainId !== "base" || p.baseToken?.symbol !== symbol) continue;
    const a = p.baseToken.address.toLowerCase();
    const liq = p.liquidity?.usd || 0;
    if (!byAddr.has(a) || byAddr.get(a).liq < liq) byAddr.set(a, { addr: a, liq, dexName: p.baseToken.name });
  }
  return [...byAddr.values()].sort((x, y) => y.liq - x.liq);
}

const CANDIDATES = [
  { symbol: "AERO", project: "Aerodrome", addr: "0x940181a94A35A4569E4529A3CDfB74e38FD98631" },
  { symbol: "DEGEN", project: "Degen", addr: "0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed" },
  { symbol: "WELL", project: "Moonwell" },
  { symbol: "ENJOY", project: "Enjoy" },
  { symbol: "TOSHI", project: "Toshi" },
];

const results = [];
for (const c of CANDIDATES) {
  let addrs = c.addr ? [{ addr: c.addr.toLowerCase(), liq: null, dexName: null }] : await discover(c.symbol);
  let done = false;
  for (const cand of addrs.slice(0, 5)) {
    try {
      const v = await verify(cand.addr);
      const pass = v.symbol === c.symbol;
      console.log(`${pass ? "PASS" : "fail"}  ${c.symbol.padEnd(6)} ${cand.addr} name="${v.name}" symbol="${v.symbol}" dec=${v.decimals}${cand.liq != null ? ` liq=$${Math.round(cand.liq)} dexName="${cand.dexName}"` : " (known addr)"}`);
      if (pass && !done) {
        results.push({ ...c, contract: cand.addr, ...v, pass: true });
        done = true;
      }
    } catch (e) {
      console.log(`fail  ${c.symbol.padEnd(6)} ${cand.addr} error ${e.message}`);
    }
  }
  if (!done) results.push({ ...c, pass: false });
}
writeFileSync(new URL("./base-verified.json", import.meta.url), JSON.stringify(results, null, 2));
console.log("\nWrote scripts/base-verified.json");
