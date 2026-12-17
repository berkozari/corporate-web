import { isIP } from "node:net";

// Exact IP identity, not the /64 grouping used for rate limiting.
export function canonicalProxyIp(value: string): string | null {
  if (value.includes("%")) return null;
  if (isIP(value) === 4) return value;
  if (isIP(value) !== 6) return null;
  const address = new URL(`http://[${value}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(address);
  if (mapped?.[1] && mapped[2]) {
    const high = Number.parseInt(mapped[1], 16);
    const low = Number.parseInt(mapped[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return address;
}

export function createTrustProxy(addresses: readonly string[]) {
  if (addresses.length === 0) return false as const;
  const allowed = new Set(addresses.map(canonicalProxyIp));
  if (allowed.has(null)) throw new Error("Invalid trusted proxy address");
  return (address: string, hop: number): boolean => {
    const canonical = canonicalProxyIp(address);
    return hop === 0 && canonical !== null && allowed.has(canonical);
  };
}
