import Link from "next/link";
import type { PublicNavigationEntry } from "@corporate-web/contracts";
import type { ReactNode } from "react";

type Variant = "header" | "footer" | "inline";
export function SiteNavigation({
  entries,
  label,
  variant = "inline",
}: {
  entries: PublicNavigationEntry[];
  label: string;
  variant?: Variant;
}) {
  if (!entries.length) return null;
  function branch(parent: string | null, depth: number): ReactNode {
    if (depth > 3) return null;
    const rows = entries.filter((item) => item.parentId === parent);
    if (!rows.length) return null;
    return (
      <ul className={depth === 1 ? "site-nav-root" : "site-nav-nested"}>
        {rows.map((item) => {
          const children = branch(item.id, depth + 1);
          return (
            <li key={item.id} className="site-nav-item">
              {item.kind === "GROUP" ? (
                children && (
                  <details className="site-nav-group">
                    <summary>{item.label}</summary>
                    {children}
                  </details>
                )
              ) : (
                <>
                  {item.kind === "EXTERNAL" ? (
                    <a
                      className="site-nav-link"
                      href={item.href}
                      target={item.openInNewTab ? "_blank" : undefined}
                      rel={item.openInNewTab ? "noopener noreferrer" : undefined}
                    >
                      {item.label}
                    </a>
                  ) : (
                    <Link className="site-nav-link" href={item.href} prefetch={false}>
                      {item.label}
                    </Link>
                  )}
                  {children}
                </>
              )}
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <nav aria-label={label} className={`site-nav site-nav-${variant}`}>
      {branch(null, 1)}
    </nav>
  );
}
