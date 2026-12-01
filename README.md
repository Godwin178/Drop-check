# DropCheck — Solana & Base Airdrop Checker

Paste any **Solana** or **Base** wallet address and DropCheck tells you which
well-known airdrop tokens that wallet actually holds, how much, and roughly
what they are worth — straight from public chain data.

**DropCheck reads public chain data only. It never asks for a seed phrase or
private key. Always claim from official links.**

Built by **Okhiku Godwin**.

## How it works

1. You paste an address. DropCheck auto-detects the chain: `0x…` (40 hex
   chars) means Base/EVM; a 32–44 character base58 string means Solana.
2. A server-side API route (`app/api/check/route.ts`) reads the wallet's real
   balances — your browser never talks to chain endpoints directly, so there
   are no CORS problems:
   - **Solana:** the public RPC at `api.mainnet-beta.solana.com`
     (`getBalance` + `getTokenAccountsByOwner` with `jsonParsed`, for both the
     classic SPL Token program and Token-2022).
   - **Base:** the Blockscout API
     (`base.blockscout.com/api/v2/addresses/<addr>/token-balances`) first; if
     it does not answer, DropCheck falls back to direct `eth_call balanceOf`
     checks for every registry token against `mainnet.base.org`.
3. Balances are matched against the bundled registry in
   `data/airdrops.json` (see below).
4. Prices are best-effort and purely cosmetic — if a price source is down,
   amounts are shown without USD values:
   - Solana: Jupiter Price API (the old v2 endpoint has been retired by
     Jupiter, so the app falls back to the live v3 API on `lite-api.jup.ag`).
   - Base: DexScreener token endpoint (highest-liquidity Base pair).

## The registry — verified, not scraped

Every entry in `data/airdrops.json` was **verified on-chain** before being
included (verification date: 2026-12-01; scripts in `scripts/`):

- **Solana:** the mint account was fetched and its Metaplex metadata account
  was derived and parsed — the on-chain name and symbol had to match the
  project. Cross-checked against CoinGecko platform listings where needed.
- **Base:** `name()`, `symbol()` and `decimals()` were called via `eth_call`
  against `mainnet.base.org`; the on-chain symbol had to match exactly.

Candidates that failed verification were **dropped**, including:

- Sanctum's token under the ticker "CLOUD" — the verified Sanctum mint's
  on-chain symbol is **SANC** (it was distributed in Sanctum's "Cloud"
  launch), so it is listed as SANC with a note, not as CLOUD.
- A "CLOUD OF DUST" memecoin and several pump clones that reuse real symbols.
- ENJOY on Base — no Base contract carries that symbol on-chain (ENJOY lives
  on the Zora network), so it is not listed.
- Lower-liquidity clone contracts reusing the TOSHI and MORPHO symbols.

Current registry: **11 Solana programs** (Jupiter, Jito, Wormhole, Tensor,
MEW, Kamino, Drift, Sanctum, io.net, Zeta Markets, deBridge) and **6 Base
programs** (Aerodrome, Degen, Moonwell, Toshi, Zora, Morpho).

Claim URLs point only at official project sites. A "received" match means the
wallet holds the token — it may have received the airdrop or bought the token
later; DropCheck cannot tell the two apart, and says so in the UI.

## Safety

- Address input only. There is no wallet connection, no signing, and no place
  to enter a seed phrase or private key — by design.
- All chain reads are public and read-only. Nothing is ever sent anywhere.
- Never trust a "claim" page linked from anywhere except the project's
  official site. DropCheck links only to official sites and labels them.

## Run it

```bash
npm install
npm run build
npm start        # http://localhost:3000
```

Development: `npm run dev`.

## Roadmap

- More airdrop programs in the registry (each one on-chain verified first).
- More chains (Ethereum mainnet, Arbitrum, ZKsync Era, Linea).
- Free claim-deadline alerts: get notified before a claim window you qualify
  for closes.
- "Received vs sold" history view using public transfer data.

## Tech

Next.js (App Router) + TypeScript, plain CSS, no wallet libraries and no API
keys — all data comes from free public endpoints.

## License

MIT
