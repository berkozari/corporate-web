import Link from "next/link";
import type { PublicNavigationEntry } from "@corporate-web/contracts";
export function SiteNavigation({
  entries,
  label,
}: {
  entries: PublicNavigationEntry[];
  label: string;
}) {
  if (!entries.length) return null;
  function branch(parent: string | null, depth: number): React.ReactNode {
    if (depth > 3) return null;
    const rows = entries.filter((item) => item.parentId === parent);
    if (!rows.length) return null;
    return (
      <ul className={depth === 1 ? "flex flex-wrap gap-x-5 gap-y-2" : "space-y-1 border-s ps-3"}>
        {rows.map((item) => (
          <li key={item.id} className="space-y-1">
            {item.kind === "GROUP" ? (
              <span className="font-medium">{item.label}</span>
            ) : item.kind === "EXTERNAL" ? (
              <a
                href={item.href}
                target={item.openInNewTab ? "_blank" : undefined}
                rel={item.openInNewTab ? "noopener noreferrer" : undefined}
              >
                {item.label}
              </a>
            ) : (
              <Link href={item.href} prefetch={false}>
                {item.label}
              </Link>
            )}
            {branch(item.id, depth + 1)}
          </li>
        ))}
      </ul>
    );
  }
  return <nav aria-label={label}>{branch(null, 1)}</nav>;
}
