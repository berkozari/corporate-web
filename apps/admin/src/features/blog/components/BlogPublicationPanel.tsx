import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { BlogPublicationCommand } from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { activeScope } from "@/features/corporate-content/utils/content-editor";
import { CoverPreview } from "@/features/corporate-content/components/CoverPreview";
import {
  blogPublicationKey,
  commandBlogPublication,
  getBlogPublication,
} from "../services/blog-publication.api";
import { BlogRichTextEditor } from "./BlogRichTextEditor";

type Props = {
  scope: string;
  id: string;
  disabled: boolean;
  run: (action: () => Promise<void>, success: string) => void;
};
export function BlogPublicationPanel({ scope, id, disabled, run }: Props) {
  const [loaded, setLoaded] = useState(false);
  const client = useQueryClient();
  const key = blogPublicationKey(scope, id);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getBlogPublication(id, signal),
    enabled: false,
    retry: false,
    gcTime: 0,
  });
  const status = loaded && !query.isFetching && !query.isError ? query.data : undefined;
  const working = status?.working;
  const live = status?.live;
  const sourceChanged = !!working && status?.sourceHash !== working.sourceHash;
  function refresh() {
    if (disabled || !activeScope(scope)) return;
    setLoaded(true);
    void query.refetch();
  }
  function send(command: BlogPublicationCommand, confirmation: string) {
    if (disabled || !status || !activeScope(scope) || !window.confirm(confirmation)) return;
    run(async () => {
      // A rejected or uncertain write must be followed by a fresh status request.
      setLoaded(false);
      const result = await commandBlogPublication(id, command);
      if (activeScope(scope)) {
        client.setQueryData(key, result);
        setLoaded(true);
      }
    }, "Publication workflow updated.");
  }
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="font-semibold">Blog publication</h2>
      <p className="text-sm text-muted-foreground">
        Review captures the currently saved server content, including both locales and related
        records. Saving editorial content never changes the live revision.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || query.isFetching}
        onClick={refresh}
      >
        {loaded ? "Refresh publication status" : "Load publication status"}
      </Button>
      {query.isFetching && <p role="status">Loading publication status…</p>}
      {loaded && query.isError && (
        <p role="alert">Unable to load publication status. Refresh before continuing.</p>
      )}
      {status && (
        <>
          <p>Live: {live ? `Revision ${live.number}` : "Not published"}</p>
          <p>
            Working:{" "}
            {working ? `Revision ${working.number} — ${working.state}` : "DRAFT (editorial source)"}
          </p>
          {sourceChanged && (
            <p role="alert">
              Saved source changed after submission. Withdraw this revision and submit again.
            </p>
          )}
          {status.blockers.map((blocker) => (
            <p key={blocker} role="alert">
              {blocker}
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            {!working && (
              <Button
                type="button"
                disabled={disabled || status.blockers.length > 0}
                onClick={() =>
                  send(
                    { action: "submit", expectedSourceHash: status.sourceHash },
                    "Capture the current saved server content for review?",
                  )
                }
              >
                Submit for review
              </Button>
            )}
            {working && (
              <>
                {working.state === "IN_REVIEW" && (
                  <Button
                    type="button"
                    disabled={disabled || sourceChanged || status.blockers.length > 0}
                    onClick={() =>
                      send(
                        {
                          action: "approve",
                          revisionId: working.id,
                          expectedVersion: working.version,
                        },
                        "Approve the frozen bilingual revision?",
                      )
                    }
                  >
                    Approve revision
                  </Button>
                )}
                {working.state === "APPROVED" && (
                  <Button
                    type="button"
                    disabled={disabled || sourceChanged || status.blockers.length > 0}
                    onClick={() =>
                      send(
                        {
                          action: "publish",
                          revisionId: working.id,
                          expectedVersion: working.version,
                        },
                        "Publish both locales atomically?",
                      )
                    }
                  >
                    Publish revision
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled}
                  onClick={() =>
                    send(
                      {
                        action: "withdraw",
                        revisionId: working.id,
                        expectedVersion: working.version,
                      },
                      "Withdraw this revision? The saved draft and live revision will remain unchanged.",
                    )
                  }
                >
                  Withdraw revision
                </Button>
              </>
            )}
            {live && (
              <Button
                type="button"
                variant="destructive"
                disabled={disabled}
                onClick={() =>
                  send(
                    { action: "unpublish", revisionId: live.id, expectedVersion: live.version },
                    "Remove both locales from the live projection?",
                  )
                }
              >
                Unpublish blog
              </Button>
            )}
          </div>
          {working && (
            <details key={working.id} className="space-y-3 rounded border p-3">
              <summary className="cursor-pointer font-medium">Frozen review snapshot</summary>
              <p>
                Author: {working.snapshot.author.displayName} ({working.snapshot.author.slug})
              </p>
              <p>Featured: {working.snapshot.isFeatured ? "Yes" : "No"}</p>
              {working.snapshot.author.photoMediaId && (
                <div>
                  <p>Author photo</p>
                  <CoverPreview scope={scope} id={working.snapshot.author.photoMediaId} />
                </div>
              )}
              {working.snapshot.coverMediaId && (
                <div>
                  <p>Cover image</p>
                  <CoverPreview scope={scope} id={working.snapshot.coverMediaId} />
                </div>
              )}
              {(["en", "tr"] as const).map((locale) => (
                <div key={locale} className="space-y-2 rounded border p-3">
                  <h3 className="font-medium">
                    {locale.toUpperCase()} — {working.snapshot[locale].title}
                  </h3>
                  <p>Slug: {working.snapshot[locale].slug}</p>
                  <p>{working.snapshot[locale].excerpt}</p>
                  <p>SEO title: {working.snapshot[locale].seoTitle ?? "—"}</p>
                  <p>SEO description: {working.snapshot[locale].seoDescription ?? "—"}</p>
                  <p>
                    Categories:{" "}
                    {working.snapshot.categories
                      .map((row) => `${row[locale].name} (${row[locale].slug})`)
                      .join(", ") || "—"}
                  </p>
                  <p>
                    Tags:{" "}
                    {working.snapshot.tags
                      .map((row) => `${row[locale].name} (${row[locale].slug})`)
                      .join(", ") || "—"}
                  </p>
                  <BlogRichTextEditor
                    initialDocument={working.snapshot[locale].body}
                    label={`Frozen ${locale.toUpperCase()} content`}
                    disabled
                    onChange={() => undefined}
                  />
                </div>
              ))}
            </details>
          )}
          {status.history.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Revision history and its images are retained. Posts with revision history cannot be
              permanently deleted.
            </p>
          )}
          <h3 className="font-medium">Recent revisions (up to 20)</h3>
          <ul className="space-y-1 text-sm">
            {status.history.map((row) => (
              <li key={row.id}>
                Revision {row.number} — {row.state}
                {row.retiredAt ? " (retired)" : ""} — {row.createdAt}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
