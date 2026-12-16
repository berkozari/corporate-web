import { SITE_CONFIGURATION_KEY, SITE_LEGAL_CONSENT_KEY } from "@corporate-web/contracts";
import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { hasPermissions, permissions } from "@/features/auth/utils/permissions";
import { authStore } from "@/stores/auth.store";
import { adminDataKeys } from "@/lib/admin-data-keys";
import { ApiError } from "@/services/api/api-error";
import {
  parseSettingForm,
  settingGroupSchema,
  type Setting,
  type SettingGroup,
} from "../schemas/settings.schema";
import {
  createSetting,
  deleteSetting,
  listSettings,
  updateSetting,
} from "../services/settings.api";
const managedKey = (key: string | null) =>
  key === SITE_CONFIGURATION_KEY || key === SITE_LEGAL_CONSENT_KEY;
const emptyForm = { key: "", value: '""', group: "GENERAL", description: "" };
const fieldClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
function SettingsData({ scope }: { scope: string }) {
  const role = useAuthStore((state) => state.session?.user.role);
  const [page, setPage] = useState(1);
  const [group, setGroup] = useState<SettingGroup | "">("");
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const client = useQueryClient();
  const list = useQuery({
    queryKey: adminDataKeys.settingsPage(scope, page, group),
    queryFn: ({ signal }) => listSettings(page, group, signal),
    retry: false,
  });
  const can = (permission: (typeof permissions.settings)[keyof typeof permissions.settings]) =>
    hasPermissions(role, [permission]);
  function reset() {
    setEditing(null);
    setForm(emptyForm);
    setError("");
  }
  function edit(setting: Setting) {
    setEditing(setting.key);
    setForm({
      key: setting.key,
      value: JSON.stringify(setting.value, null, 2),
      group: setting.group,
      description: setting.description ?? "",
    });
    setError("");
    setNotice("");
  }
  async function run(
    action: () => Promise<unknown>,
    permission: (typeof permissions.settings)[keyof typeof permissions.settings],
  ) {
    const current = authStore.getState();
    if (
      lock.current ||
      current.session?.scopeId !== scope ||
      !hasPermissions(current.session.user.role, [permission])
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      reset();
      setPage(1);
      setGroup("");
      setNotice("Saved successfully.");
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? "A setting with this key already exists."
          : "The operation could not be confirmed. Refresh the list before retrying.",
      );
    } finally {
      if (authStore.getState().session?.scopeId === scope)
        await client.invalidateQueries({ queryKey: adminDataKeys.settings(scope) });
      lock.current = false;
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    try {
      const { key, ...fields } = parseSettingForm(form);
      if (managedKey(key) || managedKey(editing))
        throw new Error("Use Site Configuration to manage this key.");
      if (editing) {
        void run(() => updateSetting(editing, fields), permissions.settings.update);
      } else {
        void run(() => createSetting({ key, ...fields }), permissions.settings.create);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid setting.");
      setNotice("");
    }
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">System settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage application configuration. Never store credentials here.
        </p>
      </div>
      {list.isSuccess &&
        (editing ? can(permissions.settings.update) : can(permissions.settings.create)) && (
          <Card>
            <CardHeader>
              <CardTitle>{editing ? "Edit setting" : "Create setting"}</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={submit} className="space-y-3" aria-label="Setting form">
                <label className="block text-sm">
                  Key
                  <input
                    className={fieldClass}
                    value={form.key}
                    required
                    maxLength={150}
                    readOnly={busy || editing !== null}
                    onChange={(e) => setForm({ ...form, key: e.target.value })}
                    placeholder="verification.example"
                  />
                </label>
                <label className="block text-sm">
                  Group
                  <select
                    className={fieldClass}
                    value={form.group}
                    disabled={busy}
                    onChange={(e) => setForm({ ...form, group: e.target.value })}
                  >
                    {settingGroupSchema.options.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  Value (JSON)
                  <textarea
                    className={fieldClass + " font-mono"}
                    rows={4}
                    value={form.value}
                    readOnly={busy}
                    onChange={(e) => setForm({ ...form, value: e.target.value })}
                  />
                </label>
                <label className="block text-sm">
                  Description
                  <textarea
                    className={fieldClass}
                    rows={2}
                    maxLength={500}
                    value={form.description}
                    readOnly={busy}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </label>
                <div className="flex gap-2">
                  <Button type="submit" disabled={busy}>
                    {editing ? "Save changes" : "Create setting"}
                  </Button>
                  <Button type="button" variant="outline" disabled={busy} onClick={reset}>
                    Cancel
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Configuration</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              Filter by group
              <select
                className={fieldClass}
                value={group}
                disabled={busy}
                onChange={(e) => {
                  setGroup(e.target.value === "" ? "" : settingGroupSchema.parse(e.target.value));
                  setPage(1);
                }}
              >
                <option value="">All groups</option>
                {settingGroupSchema.options.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
            <Button
              variant="outline"
              disabled={busy || list.isFetching}
              onClick={() => void list.refetch()}
            >
              Refresh settings
            </Button>
          </div>
          {list.isError ? (
            <p role="alert">Unable to load settings. Check your permissions and try again.</p>
          ) : list.isPending ? (
            <p role="status">Loading settings...</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {list.data.meta.pagination.total} settings
              </p>
              {list.data.data.length === 0 && <p>No settings found.</p>}
              {list.data.data.map((setting) => (
                <div key={setting.id} className="min-w-0 space-y-2 rounded-md border p-3">
                  <p className="font-medium break-all">{setting.key}</p>
                  {managedKey(setting.key) && (
                    <p>Managed in Site Configuration (read-only here).</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {setting.group} · {setting.isPublic ? "Public" : "Private"}
                  </p>
                  {setting.description && (
                    <p className="text-sm break-words">{setting.description}</p>
                  )}
                  <pre className="max-h-48 overflow-auto rounded bg-muted p-2 text-xs break-all whitespace-pre-wrap">
                    {JSON.stringify(setting.value, null, 2)}
                  </pre>
                  <div className="flex gap-2">
                    {!managedKey(setting.key) && can(permissions.settings.update) && (
                      <Button
                        variant="outline"
                        disabled={busy || list.isFetching}
                        onClick={() => edit(setting)}
                      >
                        Edit
                      </Button>
                    )}
                    {!managedKey(setting.key) && can(permissions.settings.delete) && (
                      <Button
                        variant="destructive"
                        disabled={busy || list.isFetching}
                        onClick={() => {
                          if (window.confirm("Delete setting " + setting.key + "?"))
                            void run(() => deleteSetting(setting.key), permissions.settings.delete);
                        }}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  disabled={busy || page <= 1 || list.isFetching}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </Button>
                <span className="text-sm">Page {page}</span>
                <Button
                  variant="outline"
                  disabled={busy || !list.data.meta.pagination.hasNextPage || list.isFetching}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
export function SettingsManager() {
  const scope = useAuthStore((state) => state.session?.scopeId);
  return scope ? <SettingsData key={scope} scope={scope} /> : null;
}
