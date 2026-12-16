import { useRef, useState, type FormEvent } from "react";
import {
  siteConfigurationSchema,
  siteSocialPlatformSchema,
  siteThemeSchema,
  type SiteConfiguration,
  type SiteConfigurationState,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { MediaPicker } from "@/features/media/components/MediaPicker";
import { activeScope } from "@/features/corporate-content/utils/content-editor";
import { saveSiteConfiguration } from "../services/site-configuration.api";
import { ApiError } from "@/services/api/api-error";
const empty: SiteConfiguration = {
  general: { siteName: { en: "", tr: "" }, description: null },
  branding: { logoMediaId: null, faviconMediaId: null, theme: "system", primaryColor: null },
  company: { legalName: null, email: null, phone: null, address: null, socialLinks: [] },
};
const style = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span>{label}</span>
      <input
        className={style}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
function localized(value: { en: string; tr: string } | null, locale: "en" | "tr", text: string) {
  const next = { ...(value ?? { en: "", tr: "" }), [locale]: text };
  return next.en || next.tr ? next : null;
}
export function SiteConfigurationEditor({
  initial,
  scope,
  onReload,
}: {
  initial: SiteConfigurationState;
  scope: string;
  onReload: () => void;
}) {
  const [draft, setDraft] = useState(initial.configuration ?? empty);
  const [version, setVersion] = useState(initial.version);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [picker, setPicker] = useState<"logoMediaId" | "faviconMediaId" | null>(null);
  function general<K extends keyof SiteConfiguration["general"]>(
    key: K,
    value: SiteConfiguration["general"][K],
  ) {
    setDraft((old) => ({ ...old, general: { ...old.general, [key]: value } }));
  }
  function branding<K extends keyof SiteConfiguration["branding"]>(
    key: K,
    value: SiteConfiguration["branding"][K],
  ) {
    setDraft((old) => ({ ...old, branding: { ...old.branding, [key]: value } }));
  }
  function company<K extends keyof SiteConfiguration["company"]>(
    key: K,
    value: SiteConfiguration["company"][K],
  ) {
    setDraft((old) => ({ ...old, company: { ...old.company, [key]: value } }));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || blocked || !activeScope(scope)) return;
    setError("");
    setNotice("");
    const parsed = siteConfigurationSchema.safeParse(draft);
    if (!parsed.success) {
      setError(
        "Invalid configuration: " +
          parsed.error.issues.map((issue) => issue.path.join(".")).join(", "),
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const saved = await saveSiteConfiguration({
        expectedVersion: version,
        configuration: parsed.data,
      });
      if (!activeScope(scope)) return;
      if (!saved.configuration || saved.version !== version + 1)
        throw new Error("Invalid save result");
      setDraft(saved.configuration);
      setVersion(saved.version);
      setNotice("Configuration saved.");
    } catch (e) {
      if (activeScope(scope)) {
        setBlocked(true);
        setError(
          e instanceof ApiError && e.status === 409
            ? "Conflict or unavailable media. Reload before another change."
            : "Save could not be confirmed. Reload before another change.",
        );
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Site Configuration</h1>
        <span>Version {version}</span>
        <Button type="button" variant="outline" disabled={busy} onClick={onReload}>
          Reload configuration
        </Button>
      </div>
      <form aria-label="Site configuration" onSubmit={(e) => void submit(e)}>
        <fieldset disabled={busy || blocked} className="space-y-5">
          <section className="space-y-3 rounded-md border p-4">
            <h2 className="font-semibold">General</h2>
            {(["en", "tr"] as const).map((locale) => (
              <div key={locale} className="space-y-2">
                <Field
                  label={`Site name (${locale.toUpperCase()})`}
                  value={draft.general.siteName[locale]}
                  onChange={(value) =>
                    general("siteName", { ...draft.general.siteName, [locale]: value })
                  }
                />
                <Field
                  label={`Description (${locale.toUpperCase()})`}
                  value={draft.general.description?.[locale] ?? ""}
                  onChange={(value) =>
                    general("description", localized(draft.general.description, locale, value))
                  }
                />
              </div>
            ))}
          </section>
          <section className="space-y-3 rounded-md border p-4">
            <h2 className="font-semibold">Branding</h2>
            {(["logoMediaId", "faviconMediaId"] as const).map((field) => (
              <div key={field} className="space-y-2">
                <p>
                  {field === "logoMediaId" ? "Logo" : "Favicon"}:{" "}
                  <span className="break-all">{draft.branding[field] ?? "Not selected"}</span>
                </p>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setPicker(field)}>
                    Select {field === "logoMediaId" ? "logo" : "favicon"}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => branding(field, null)}>
                    Clear {field === "logoMediaId" ? "logo" : "favicon"}
                  </Button>
                </div>
              </div>
            ))}
            <label className="block text-sm">
              Theme
              <select
                className={style}
                value={draft.branding.theme}
                onChange={(e) => branding("theme", siteThemeSchema.parse(e.target.value))}
              >
                {siteThemeSchema.options.map((theme) => (
                  <option key={theme}>{theme}</option>
                ))}
              </select>
            </label>
            <Field
              label="Primary color (HEX)"
              value={draft.branding.primaryColor ?? ""}
              onChange={(value) => branding("primaryColor", value || null)}
            />
          </section>
          <section className="space-y-3 rounded-md border p-4">
            <h2 className="font-semibold">Company information</h2>
            <Field
              label="Legal name"
              value={draft.company.legalName ?? ""}
              onChange={(v) => company("legalName", v || null)}
            />
            <Field
              label="Email"
              value={draft.company.email ?? ""}
              onChange={(v) => company("email", v || null)}
            />
            <Field
              label="Phone"
              value={draft.company.phone ?? ""}
              onChange={(v) => company("phone", v || null)}
            />
            {(["en", "tr"] as const).map((locale) => (
              <Field
                key={locale}
                label={`Address (${locale.toUpperCase()})`}
                value={draft.company.address?.[locale] ?? ""}
                onChange={(v) => company("address", localized(draft.company.address, locale, v))}
              />
            ))}
          </section>
          <section className="space-y-3 rounded-md border p-4">
            <h2 className="font-semibold">Social media</h2>
            {siteSocialPlatformSchema.options.map((platform) => (
              <Field
                key={platform}
                label={platform}
                value={
                  draft.company.socialLinks.find((link) => link.platform === platform)?.url ?? ""
                }
                onChange={(url) =>
                  company("socialLinks", [
                    ...draft.company.socialLinks.filter((link) => link.platform !== platform),
                    ...(url ? [{ platform, url }] : []),
                  ])
                }
              />
            ))}
          </section>
          <Button type="submit">Save configuration</Button>
        </fieldset>
      </form>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {picker && (
        <MediaPicker
          onClose={() => setPicker(null)}
          onSelect={(ids) => {
            if (activeScope(scope) && !lock.current && !blocked && ids[0]) branding(picker, ids[0]);
          }}
        />
      )}
    </div>
  );
}
