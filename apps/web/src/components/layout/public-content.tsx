import type { ReactNode } from "react";

/** Server-compatible presentation primitives; no fetching, hooks or client state. */
export function PublicPageFrame({
  children,
  width = "wide",
}: {
  children: ReactNode;
  width?: "wide" | "reading";
}) {
  const className =
    width === "reading" ? "site-container site-page site-page-reading" : "site-container site-page";

  return <main className={className}>{children}</main>;
}

export function PublicPageTitle({ children }: { children: ReactNode }) {
  return <h1 className="site-title">{children}</h1>;
}

export function PublicNotice({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "error";
}) {
  return (
    <div className="site-content-notice" role={tone === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}
