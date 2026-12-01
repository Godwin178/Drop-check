const RPC = "https://mainnet.base.org";
let id = 1;
async function ethCall(to, data) {
  const res = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: id++, method: "eth_call", params: [{ to, data }, "latest"] }) });
  const j = await res.json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j.result;
}
function decodeString(hex) {
  if (!hex || hex === "0x") return null;
  const buf = Buffer.from(hex.slice(2), "hex");
  if (buf.length >= 64) {
    const off = Number(BigInt("0x" + buf.subarray(0, 32).toString("hex")));
    if (off + 32 <= buf.length) {
      const len = Number(BigInt("0x" + buf.subarray(off, off + 32).toString("hex")));
      if (off + 32 + len <= buf.length) return buf.subarray(off + 32, off + 32 + len).toString("utf8").replace(/\0+$/g, "");
    }
  }
  return buf.subarray(0, 32).toString("utf8").replace(/\0+$/g, "") || null;
}
async function discover(symbol) {
  const res = await fetch("https://api.dexscreener.com/latest/dex/search?q=" + encodeURIComponent(symbol));
  const j = await res.json(); const byAddr = new Map();
  for (const p of j.pairs || []) {
    if (p.chainId !== "base" || p.baseToken?.symbol !== symbol) continue;
    const a = p.baseToken.address.toLowerCase(); const liq = p.liquidity?.usd || 0;
    if (!byAddr.has(a) || byAddr.get(a).liq < liq) byAddr.set(a, { addr: a, liq, dexName: p.baseToken.name });
  }
  return [...byAddr.values()].sort((x, y) => y.liq - x.liq);
}
for (const symbol of ["ZORA", "MORPHO"]) {
  console.log(`=== ${symbol} ===`);
  const cands = await discover(symbol);
  for (const c of cands.slice(0, 4)) {
    try {
      const name = decodeString(await ethCall(c.addr, "0x06fdde03"));
      const sym = decodeString(await ethCall(c.addr, "0x95d89b41"));
      const dec = Number(BigInt(await ethCall(c.addr, "0x313ce567")));
      console.log(`  ${sym === symbol ? "PASS" : "fail"} ${c.addr} name="${name}" symbol="${sym}" dec=${dec} liq=$${Math.round(c.liq)} dexName="${c.dexName}"`);
    } catch (e) { console.log(`  fail ${c.addr} ${e.message}`); }
  }
  if (!cands.length) console.log("  no Base pairs with exact symbol");
}
