// Retry KMNO + CLOUD: enumerate ALL DexScreener Solana pairs with the exact
// symbol, try each unique mint on-chain (Metaplex metadata) until one passes.
import { createHash } from "node:crypto";

const RPC = "https://api.mainnet-beta.solana.com";
const META_PROGRAM = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58decode(s) {
  let n = 0n;
  for (const c of s) { const i = B58.indexOf(c); if (i < 0) throw new Error("bad b58"); n = n * 58n + BigInt(i); }
  let hex = n.toString(16); if (hex.length % 2) hex = "0" + hex;
  const body = n === 0n ? Buffer.alloc(0) : Buffer.from(hex, "hex");
  let z = 0; while (z < s.length && s[z] === "1") z++;
  return Buffer.concat([Buffer.alloc(z), body]);
}
function b58encode(buf) {
  let n = buf.length ? BigInt("0x" + Buffer.from(buf).toString("hex")) : 0n;
  let out = "";
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  let z = 0; while (z < buf.length && buf[z] === 0) z++;
  return "1".repeat(z) + out;
}
const P = 2n ** 255n - 19n;
function modPow(a, e, m) { let r = 1n; a %= m; while (e > 0n) { if (e & 1n) r = (r * a) % m; a = (a * a) % m; e >>= 1n; } return r; }
const D = ((P - 121665n) * modPow(121666n, P - 2n, P)) % P;
function isOnCurve(bytes) {
  const y = BigInt("0x" + Buffer.from(bytes).reverse().toString("hex")) & (2n ** 255n - 1n);
  const y2 = (y * y) % P; const u = (y2 - 1n + P) % P; const v = (D * y2 + 1n) % P;
  if (v === 0n) return false;
  const xx = (u * modPow(v, P - 2n, P)) % P;
  if (xx === 0n) return true;
  return modPow(xx, (P - 1n) / 2n, P) === 1n;
}
function findPda(seeds, programId) {
  const prog = b58decode(programId);
  for (let bump = 255; bump >= 0; bump--) {
    const h = createHash("sha256");
    for (const s of seeds) h.update(s);
    h.update(Buffer.from([bump])); h.update(prog); h.update(Buffer.from("ProgramDerivedAddress"));
    const d = h.digest();
    if (!isOnCurve(d)) return b58encode(d);
  }
  throw new Error("no PDA");
}
async function rpc(method, params) {
  const res = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await res.json();
  if (j.error) throw new Error(JSON.stringify(j.error));
  return j.result;
}
async function getAccount(addr) {
  const r = await rpc("getAccountInfo", [addr, { encoding: "base64" }]);
  return r?.value ? Buffer.from(r.value.data[0], "base64") : null;
}
function parseMetadata(buf) {
  let off = 65;
  const readStr = () => { const len = buf.readUInt32LE(off); off += 4; const s = buf.subarray(off, off + len).toString("utf8").replace(/\0+$/g, ""); off += len; return s; };
  return { name: readStr(), symbol: readStr() };
}
async function candidates(symbol) {
  const res = await fetch("https://api.dexscreener.com/latest/dex/search?q=" + encodeURIComponent(symbol));
  const j = await res.json();
  const byMint = new Map();
  for (const p of j.pairs || []) {
    if (p.chainId !== "solana" || p.baseToken?.symbol !== symbol) continue;
    const a = p.baseToken.address;
    const liq = p.liquidity?.usd || 0;
    if (!byMint.has(a) || byMint.get(a).liq < liq) byMint.set(a, { mint: a, liq, dexName: p.baseToken.name });
  }
  return [...byMint.values()].sort((x, y) => y.liq - x.liq);
}
for (const symbol of ["KMNO", "CLOUD"]) {
  console.log(`\n=== ${symbol} ===`);
  const cands = await candidates(symbol);
  console.log(`unique mints from DexScreener: ${cands.length}`);
  let found = null;
  for (const c of cands.slice(0, 8)) {
    try {
      const mintAcct = await getAccount(c.mint);
      if (!mintAcct || mintAcct.length < 82) { console.log(`  skip ${c.mint} (no mint acct)`); continue; }
      const pda = findPda([Buffer.from("metadata"), b58decode(META_PROGRAM), b58decode(c.mint)], META_PROGRAM);
      const metaAcct = await getAccount(pda);
      if (!metaAcct) { console.log(`  skip ${c.mint} (no metadata)`); continue; }
      const meta = parseMetadata(metaAcct);
      console.log(`  ${c.mint} liq=$${Math.round(c.liq)} dexName="${c.dexName}" onChain name="${meta.name}" symbol="${meta.symbol}" dec=${mintAcct[44]}`);
      if (meta.symbol === symbol && !found) found = { ...c, ...meta, decimals: mintAcct[44] };
    } catch (e) { console.log(`  ${c.mint} error ${e.message}`); }
  }
  console.log(found ? `VERIFIED ${symbol}: ${found.mint} ("${found.name}", dec ${found.decimals})` : `NOT VERIFIED: ${symbol}`);
}
