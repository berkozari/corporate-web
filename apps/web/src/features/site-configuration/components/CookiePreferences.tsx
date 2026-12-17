"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import {
  createSiteConsentRecord,
  resolveSiteConsent,
  SITE_CONSENT_MAX_AGE_MS,
  type PublicSiteLegal,
  type SiteOptionalConsent,
} from "@corporate-web/contracts";
const key = "corporate_web_consent";
const eventName = "corporate-web:consent-change";
const categories = ["preferences", "analytics", "marketing"] as const;
const empty = { preferences: false, analytics: false, marketing: false };
const labels = {
  en: {
    title: "Cookie preferences",
    necessary: "Necessary (always active)",
    preferences: "Preferences",
    analytics: "Analytics",
    marketing: "Marketing",
    accept: "Accept all",
    reject: "Reject optional",
    save: "Save preferences",
    open: "Cookie preferences",
    close: "Cancel",
    error: "Preferences could not be saved.",
  },
  tr: {
    title: "Çerez tercihleri",
    necessary: "Zorunlu (her zaman etkin)",
    preferences: "Tercihler",
    analytics: "Analitik",
    marketing: "Pazarlama",
    accept: "Tümünü kabul et",
    reject: "İsteğe bağlı olanları reddet",
    save: "Tercihleri kaydet",
    open: "Çerez tercihleri",
    close: "İptal",
    error: "Tercihler kaydedilemedi.",
  },
};
function snapshot() {
  try {
    return (
      document.cookie
        .split("; ")
        .find((item) => item.startsWith(`${key}=`))
        ?.slice(key.length + 1) ?? ""
    );
  } catch {
    return "";
  }
}
function subscribe(callback: () => void) {
  window.addEventListener(eventName, callback);
  window.addEventListener("focus", callback);
  return () => {
    window.removeEventListener(eventName, callback);
    window.removeEventListener("focus", callback);
  };
}
function decode(value: string): unknown {
  try {
    return JSON.parse(decodeURIComponent(value)) as unknown;
  } catch {
    return null;
  }
}
export function CookiePreferences({
  legal,
  locale,
}: {
  legal: PublicSiteLegal;
  locale: "en" | "tr";
}) {
  const path = usePathname();
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  const [now, setNow] = useState(Date.now);
  useEffect(() => subscribe(() => setNow(Date.now())), []);
  const resolved = resolveSiteConsent(
    decode(raw),
    legal.policyVersion,
    legal.availableCategories,
    now,
  );
  const [draft, setDraft] = useState<SiteOptionalConsent | null>(null);
  const [error, setError] = useState(false);
  const t = labels[locale];
  const visible = resolved.requiresChoice || draft !== null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<"heading" | "trigger" | null>(null);
  useEffect(() => {
    if (pendingFocus.current === "heading" && visible) {
      pendingFocus.current = null;
      headingRef.current?.focus();
    } else if (pendingFocus.current === "trigger" && !visible) {
      pendingFocus.current = null;
      triggerRef.current?.focus();
    }
  }, [visible]);
  // Draft previews do not write visitor consent or show a consent banner.
  if (path?.includes("/preview/draft")) return null;
  const selection = draft ?? resolved.categories;
  function save(requested: SiteOptionalConsent) {
    setError(false);
    try {
      const decidedAt = Date.now();
      const record = createSiteConsentRecord(
        legal.policyVersion,
        requested,
        legal.availableCategories,
        decidedAt,
      );
      const value = encodeURIComponent(JSON.stringify(record));
      document.cookie = `${key}=${value}; Path=/; Max-Age=${SITE_CONSENT_MAX_AGE_MS / 1000}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
      if (snapshot() !== value) throw new Error("Cookie unavailable");
      pendingFocus.current = "trigger";
      setNow(decidedAt);
      setDraft(null);
      window.dispatchEvent(new Event(eventName));
    } catch {
      setError(true);
    }
  }
  return (
    <div className="mx-auto max-w-5xl px-6 py-3">
      {!visible ? (
        <button
          ref={triggerRef}
          type="button"
          className="site-consent-trigger underline"
          onClick={() => {
            setError(false);
            pendingFocus.current = "heading";
            setDraft(resolved.categories);
          }}
        >
          {t.open}
        </button>
      ) : (
        <section
          aria-label={t.title}
          className="site-consent-preferences space-y-3 rounded-md border bg-background p-4 text-foreground"
        >
          <h2 ref={headingRef} tabIndex={-1} className="font-semibold">
            {t.title}
          </h2>
          <label className="flex gap-2">
            <input type="checkbox" checked disabled />
            {t.necessary}
          </label>
          {categories.map((kind) => (
            <label key={kind} className="flex gap-2">
              <input
                type="checkbox"
                checked={selection[kind] && legal.availableCategories[kind]}
                disabled={!legal.availableCategories[kind]}
                onChange={(e) => setDraft({ ...selection, [kind]: e.target.checked })}
              />
              {t[kind]}
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <button
              className="rounded border px-3 py-2"
              type="button"
              onClick={() => save(legal.availableCategories)}
            >
              {t.accept}
            </button>
            <button className="rounded border px-3 py-2" type="button" onClick={() => save(empty)}>
              {t.reject}
            </button>
            <button
              className="rounded border px-3 py-2"
              type="button"
              onClick={() => save(selection)}
            >
              {t.save}
            </button>
            {!resolved.requiresChoice && (
              <button
                type="button"
                onClick={() => {
                  setError(false);
                  pendingFocus.current = "trigger";
                  setDraft(null);
                }}
              >
                {t.close}
              </button>
            )}
          </div>
          {error && <p role="alert">{t.error}</p>}
        </section>
      )}
    </div>
  );
}
