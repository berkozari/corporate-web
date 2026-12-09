import {
  PAGE_BLOCK_REGISTRY,
  SITE_LOCALES,
  SITE_LOCALE_LABELS,
  type ReadinessState,
  type PublicationReadinessData,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";

type Props = {
  report: PublicationReadinessData | undefined;
  opened: boolean;
  loading: boolean;
  failed: boolean;
  disabled: boolean;
  onCheck: () => void;
};

const labels: Record<ReadinessState, string> = {
  READY: "Ready",
  MISSING: "Missing translation",
  INVALID: "Invalid content",
  INCOMPLETE: "Incomplete content",
  MEDIA_INVALID: "Invalid media references",
};

export function PublicationReadiness({
  report,
  opened,
  loading,
  failed,
  disabled,
  onCheck,
}: Props) {
  return (
    <section aria-label="Publication readiness" className="space-y-4 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Publication readiness</h2>
          <p className="text-sm text-muted-foreground">
            English and Turkish content must be ready before publishing.
          </p>
        </div>

        <Button type="button" variant="outline" disabled={disabled || loading} onClick={onCheck}>
          {opened ? "Refresh readiness" : "Check publication readiness"}
        </Button>
      </div>

      {disabled && (
        <p className="text-sm text-muted-foreground">
          Save pending changes before checking readiness.
        </p>
      )}

      {loading && <p role="status">Checking publication readiness...</p>}

      {failed && !loading && (
        <p role="alert" className="text-destructive">
          Unable to verify readiness. Refresh to try again.
        </p>
      )}

      {report && !loading && !failed && !disabled && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            {SITE_LOCALES.map((locale) => {
              const result = report.locales[locale];
              const percentage = Math.round((result.completed / result.total) * 100);

              return (
                <section
                  key={locale}
                  aria-label={`${locale.toUpperCase()} readiness`}
                  className="space-y-3 rounded-md border p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-medium">
                      {SITE_LOCALE_LABELS[locale]} ({locale.toUpperCase()})
                    </h3>

                    <span className="text-sm font-medium">{percentage}%</span>
                  </div>

                  <progress
                    className="h-2 w-full"
                    aria-label={`${locale.toUpperCase()} completion`}
                    value={result.completed}
                    max={result.total}
                  />

                  <p className="text-xs text-muted-foreground">
                    {result.completed}/{result.total} required items ready
                  </p>

                  <ul className="space-y-2 text-sm">
                    <li className="flex justify-between gap-2">
                      <span>Page content</span>
                      <span
                        className={
                          result.page === "READY" ? "text-muted-foreground" : "text-destructive"
                        }
                      >
                        {labels[result.page]}
                      </span>
                    </li>

                    {result.blocks.map((block) => (
                      <li key={block.blockId} className="flex justify-between gap-2">
                        <span>
                          {block.position + 1}. {PAGE_BLOCK_REGISTRY[block.type].label}
                        </span>

                        <span
                          className={
                            block.state === "READY" ? "text-muted-foreground" : "text-destructive"
                          }
                        >
                          {labels[block.state]}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>

          {report.blockLimitExceeded && (
            <p role="alert" className="text-destructive">
              The maximum allowed block count was exceeded.
            </p>
          )}

          {report.status !== "DRAFT" ? (
            <p className="text-sm">This page is already published. Unpublish before editing.</p>
          ) : report.canPublish ? (
            <p role="status" className="text-sm font-medium">
              All required content is ready.
            </p>
          ) : (
            <p role="alert" className="text-sm text-destructive">
              Complete the missing or invalid content before publishing.
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            Only enabled blocks are required. The server revalidates readiness when publishing.
          </p>
        </>
      )}
    </section>
  );
}
