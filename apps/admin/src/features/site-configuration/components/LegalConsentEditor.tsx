import { useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  siteLegalConsentResponseSchema,
  replaceSiteLegalConsentSchema,
  siteLegalPageKindSchema,
  type SiteLegalConsentConfiguration,
  type SiteLegalConsentState,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { activeScope } from "@/features/corporate-content/utils/content-editor";
import { ApiError } from "@/services/api/api-error";
const endpoint = "/admin/site-legal-consent";
const empty: SiteLegalConsentConfiguration = {
  pages: { privacyPolicy: null, cookiePolicy: null, termsOfUse: null, dataProtectionNotice: null },
  availableCategories: { preferences: false, analytics: false, marketing: false },
};
const labels = {
  privacyPolicy: "Privacy policy",
  cookiePolicy: "Cookie policy",
  termsOfUse: "Terms of use",
  dataProtectionNotice: "Data protection notice",
};
function Editor({
  scope,
  initial,
  reload,
}: {
  scope: string;
  initial: SiteLegalConsentState;
  reload: () => void;
}) {
  const [draft, setDraft] = useState(initial.configuration ?? empty);
  const [version, setVersion] = useState(initial.version);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || blocked || !activeScope(scope)) return;
    setError("");
    setNotice("");
    const parsed = replaceSiteLegalConsentSchema.safeParse({
      expectedVersion: version,
      configuration: draft,
    });
    if (!parsed.success) {
      setError("Enter valid page UUIDs or leave fields empty.");
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const result = (
        await authenticatedRequest(endpoint, siteLegalConsentResponseSchema, {
          method: "PUT",
          data: parsed.data,
        })
      ).data;
      if (!activeScope(scope)) return;
      if (!result.configuration || result.version !== version + 1)
        throw new Error("Invalid save response");
      setDraft(result.configuration);
      setVersion(result.version);
      setNotice("Legal configuration saved.");
    } catch (e) {
      if (activeScope(scope)) {
        setBlocked(true);
        setError(
          e instanceof ApiError && e.status === 409
            ? "Configuration changed. Reload before retrying."
            : "Save could not be confirmed. Reload before retrying.",
        );
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-md border p-4" aria-label="Legal and consent">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Legal & consent</h2>
        <span>Legal version {version}</span>
        <Button type="button" variant="outline" disabled={busy} onClick={reload}>
          Reload legal configuration
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Use existing CMS page UUIDs. Only published, localized pages are visible on the public site.
        Optional categories require published privacy and cookie policies.
      </p>
      <form aria-label="Legal configuration" onSubmit={(e) => void save(e)}>
        <fieldset disabled={busy || blocked} className="space-y-3">
          {siteLegalPageKindSchema.options.map((kind) => (
            <label key={kind} className="block text-sm">
              {labels[kind]} page ID
              <input
                className="block w-full rounded-md border bg-background px-3 py-2"
                value={draft.pages[kind] ?? ""}
                maxLength={36}
                onChange={(e) =>
                  setDraft((old) => ({
                    ...old,
                    pages: { ...old.pages, [kind]: e.target.value || null },
                  }))
                }
              />
            </label>
          ))}
          <p>Necessary: always enabled</p>
          {(["preferences", "analytics", "marketing"] as const).map((kind) => (
            <label key={kind} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.availableCategories[kind]}
                onChange={(e) =>
                  setDraft((old) => ({
                    ...old,
                    availableCategories: { ...old.availableCategories, [kind]: e.target.checked },
                  }))
                }
              />
              {kind}
            </label>
          ))}
          <Button type="submit">Save legal configuration</Button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
export function LegalConsentEditor({ scope }: { scope: string }) {
  const [revision, setRevision] = useState(0);
  const query = useQuery({
    queryKey: ["session", scope, "site-legal-consent", revision],
    queryFn: async ({ signal }) =>
      (await authenticatedRequest(endpoint, siteLegalConsentResponseSchema, { signal })).data,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const reload = () => setRevision((old) => old + 1);
  if (query.isPending) return <p>Loading legal configuration...</p>;
  if (query.isError)
    return (
      <div>
        <p role="alert">Unable to load legal configuration.</p>
        <Button type="button" onClick={reload}>
          Retry legal configuration
        </Button>
      </div>
    );
  return <Editor key={revision} scope={scope} initial={query.data} reload={reload} />;
}
