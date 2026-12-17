"use client";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import {
  resolveSiteConsent,
  analyticsEventInputSchema,
  type AnalyticsEventInput,
  type AnalyticsPageCategory,
  type PublicSiteLegal,
} from "@corporate-web/contracts";
const LegalContext = createContext<PublicSiteLegal | null>(null);
const cookieKey = "corporate_web_consent=";
const changeEvent = "corporate-web:consent-change";
let recordedPage = false;
export function AnalyticsProvider({
  legal,
  children,
}: {
  legal: PublicSiteLegal | null;
  children: ReactNode;
}) {
  return <LegalContext.Provider value={legal}>{children}</LegalContext.Provider>;
}
export function useAnalyticsLegal() {
  return useContext(LegalContext);
}
function allowed(legal: PublicSiteLegal | null) {
  if (!legal) return false;
  try {
    const raw = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(cookieKey))
      ?.slice(cookieKey.length);
    if (!raw) return false;
    return resolveSiteConsent(
      JSON.parse(decodeURIComponent(raw)),
      legal.policyVersion,
      legal.availableCategories,
      Date.now(),
    ).categories.analytics;
  } catch {
    return false;
  }
}
function referrer() {
  if (recordedPage) return "INTERNAL" as const;
  try {
    if (!document.referrer) return "DIRECT" as const;
    return new URL(document.referrer).origin === location.origin
      ? ("INTERNAL" as const)
      : ("EXTERNAL" as const);
  } catch {
    return "DIRECT" as const;
  }
}
export function recordAnalytics(
  legal: PublicSiteLegal | null,
  input: Omit<AnalyticsEventInput, "id">,
): boolean {
  if (!allowed(legal)) return false;
  try {
    const parsed = analyticsEventInputSchema.safeParse({ ...input, id: crypto.randomUUID() });
    if (!parsed.success) return false;
    // Never block rendering or form completion; no retry or offline queue.
    void fetch("/api/analytics/events", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "origin",
      signal: AbortSignal.timeout(5000),
      keepalive: true,
    }).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}
export function PageAnalytics({
  locale,
  category,
  slug,
}: {
  locale: "en" | "tr";
  category: AnalyticsPageCategory;
  slug?: string;
}) {
  const legal = useAnalyticsLegal();
  const sent = useRef<string | null>(null);
  useEffect(() => {
    const key = `${locale}:${category}:${slug ?? ""}`;
    const attempt = () => {
      if (sent.current === key) return;
      if (
        recordAnalytics(legal, {
          kind: "PAGE_VIEW",
          locale,
          pageCategory: category,
          ...(slug === undefined ? {} : { slug }),
          referrer: referrer(),
        })
      ) {
        sent.current = key;
        recordedPage = true;
      }
    };
    attempt();
    window.addEventListener(changeEvent, attempt);
    window.addEventListener("focus", attempt);
    return () => {
      window.removeEventListener(changeEvent, attempt);
      window.removeEventListener("focus", attempt);
    };
  }, [legal, locale, category, slug]);
  return null;
}
