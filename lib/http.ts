// Shared fetch helper with a hard timeout, so a slow public endpoint can
// never hang an API request. Returns parsed JSON or throws.
export async function fetchJson<T = unknown>(
  url: string,
  timeoutMs = 10000,
  init?: RequestInit
): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

// Format a raw integer token amount (as a decimal string) with the given
// decimals into a human display string, using string math so large
// balances never lose precision.
export function formatRawAmount(raw: string, decimals: number): string {
  const digits = raw.replace(/^0+(?=\d)/, "");
  let intPart: string;
  let fracPart: string;
  if (decimals === 0) {
    intPart = digits;
    fracPart = "";
  } else if (digits.length > decimals) {
    intPart = digits.slice(0, digits.length - decimals);
    fracPart = digits.slice(digits.length - decimals);
  } else {
    intPart = "0";
    fracPart = digits.padStart(decimals, "0");
  }
  fracPart = fracPart.replace(/0+$/, "");
  if (fracPart.length > 6) fracPart = fracPart.slice(0, 6);
  const intWithCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fracPart ? `${intWithCommas}.${fracPart}` : intWithCommas;
}

export function formatUsd(n: number): string {
  if (!Number.isFinite(n)) return "";
  if (n > 0 && n < 0.01) return "<$0.01";
  return (
    "$" +
    n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}
