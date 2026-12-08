import { isIP } from "node:net";

// Treat equivalent representations and IPv4-mapped IPv6 as the same client.
// Group IPv6 clients by /64 to limit address rotation within one network.
export function normalizeRateLimitIp(input: string): string {
  const address = input.trim();
  if (isIP(address) === 4) return `ipv4:${address}`;
  if (isIP(address) !== 6) return "unknown";
  const withoutZone = address.split("%")[0] ?? "";
  // WHATWG URL canonicalizes IPv6, including dotted IPv4 tails.
  const canonical = new URL(`http://[${withoutZone}]/`).hostname.slice(1, -1);
  const [left = "", right] = canonical.split("::");
  const head = left ? left.split(":") : [];
  const tail = right ? right.split(":") : [];
  const parts =
    right === undefined
      ? head
      : [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail];
  const groups = parts.map((part) => Number.parseInt(part, 16));
  const mapped = groups.slice(0, 5).every((part) => part === 0) && groups[5] === 0xffff;
  if (mapped) {
    const high = groups[6] ?? 0;
    const low = groups[7] ?? 0;
    return `ipv4:${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  if (canonical === "::1") return "ipv6:::1";
  return `ipv6:${groups
    .slice(0, 4)
    .map((part) => part.toString(16))
    .join(":")}::/64`;
}
