import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  PAGE_BLOCK_REGISTRY,
  isPageBlockReady,
  type PageBlockContent,
  type PageBlockDataResponse,
  type PageDetailData,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { getPreview, mediaKeys } from "@/features/media/services/media.api";
import { authStore } from "@/stores/auth.store";

const widths = { Desktop: "max-w-6xl", Tablet: "max-w-3xl", Mobile: "max-w-[390px]" } as const;
type Viewport = keyof typeof widths;
const viewports: Viewport[] = ["Desktop", "Tablet", "Mobile"];
const spacer = { SM: "h-4", MD: "h-8", LG: "h-16", XL: "h-24" } as const;
const textClass = "break-words whitespace-pre-wrap";

function PreviewImage({
  id,
  scope,
  alt,
  caption,
}: {
  id: string | null;
  scope: string;
  alt: string;
  caption?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [requested, setRequested] = useState(false);
  const query = useQuery({
    queryKey: mediaKeys.preview(scope, id ?? "", "MEDIUM"),
    queryFn: ({ signal }) => {
      const session = authStore.getState().session;
      if (!id || session?.scopeId !== scope || session.user.role !== "ADMIN")
        throw new Error("Preview unavailable");
      return getPreview(id, "MEDIUM", signal);
    },
    enabled: false,
    retry: false,
    gcTime: 0,
  });
  // A deliberate request avoids fetching potentially thousands of signed URLs on opening a page.
  function load() {
    if (!id || query.isFetching) return;
    setFailed(false);
    setRequested(true);
    void query.refetch();
  }
  const url = requested && query.isSuccess && !query.isFetching && !failed ? query.data.url : null;
  return (
    <figure className="min-w-0 space-y-2">
      {url ? (
        <img
          src={url}
          alt={alt}
          className="max-h-80 w-full rounded-md object-contain"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="grid min-h-24 place-items-center rounded-md border border-dashed p-3 text-center text-sm text-muted-foreground">
          {!id
            ? "No image selected."
            : query.isFetching
              ? "Loading image..."
              : failed || (requested && query.isError)
                ? "Image unavailable."
                : "Image not loaded."}
        </div>
      )}
      {id && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={query.isFetching}
          onClick={load}
        >
          {requested ? "Reload image" : "Load image"}
        </Button>
      )}
      {caption && (
        <figcaption className={`text-sm text-muted-foreground ${textClass}`}>{caption}</figcaption>
      )}
    </figure>
  );
}
function PreviewLink({ button }: { button: { label: string; href: string } | null }) {
  if (!button) return null;
  return (
    <div className="space-y-1">
      <span className="inline-block max-w-full rounded-md bg-primary px-4 py-2 break-words text-primary-foreground">
        {button.label}
      </span>
      <p className="text-xs break-all text-muted-foreground">Destination: {button.href}</p>
    </div>
  );
}
function BlockContent({ content, scope }: { content: PageBlockContent; scope: string }) {
  switch (content.type) {
    case "HERO":
      return (
        <div className="space-y-4 py-6">
          <h2 className={`text-3xl font-bold ${textClass}`}>{content.data.title}</h2>
          <p className={textClass}>{content.data.description}</p>
          {content.data.mediaId && (
            <PreviewImage
              key={content.data.mediaId}
              id={content.data.mediaId}
              scope={scope}
              alt="Hero image"
            />
          )}
          <PreviewLink button={content.data.button} />
        </div>
      );
    case "RICH_TEXT":
      return (
        <div className="space-y-3">
          {content.data.sections.map((section, index) =>
            section.kind === "HEADING_2" ? (
              <h2 key={index} className={`text-2xl font-semibold ${textClass}`}>
                {section.text}
              </h2>
            ) : section.kind === "HEADING_3" ? (
              <h3 key={index} className={`text-xl font-semibold ${textClass}`}>
                {section.text}
              </h3>
            ) : (
              <p key={index} className={textClass}>
                {section.text}
              </p>
            ),
          )}
        </div>
      );
    case "IMAGE":
      return (
        <PreviewImage
          key={content.data.mediaId ?? "empty"}
          id={content.data.mediaId}
          scope={scope}
          alt={content.data.altText}
          caption={content.data.caption}
        />
      );
    case "GALLERY": {
      const columns = {
        2: "@sm:grid-cols-2",
        3: "@sm:grid-cols-2 @lg:grid-cols-3",
        4: "@sm:grid-cols-2 @lg:grid-cols-4",
      } as const;
      return (
        <div className={`grid grid-cols-1 gap-3 ${columns[content.data.columns]}`}>
          {content.data.images.map((item) => (
            <PreviewImage
              key={item.mediaId}
              id={item.mediaId}
              scope={scope}
              alt={item.altText}
              caption={item.caption}
            />
          ))}
        </div>
      );
    }
    case "FEATURES":
      return (
        <div className="space-y-4">
          <h2 className={`text-2xl font-semibold ${textClass}`}>{content.data.title}</h2>
          <div className="grid gap-3 @lg:grid-cols-2">
            {content.data.items.map((item, index) => (
              <div key={index} className="min-w-0 space-y-2 rounded-md border p-3">
                {item.mediaId && (
                  <PreviewImage
                    key={item.mediaId}
                    id={item.mediaId}
                    scope={scope}
                    alt="Feature image"
                  />
                )}
                <h3 className={`font-semibold ${textClass}`}>{item.title}</h3>
                <p className={textClass}>{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      );
    case "CTA":
      return (
        <div className="space-y-3 rounded-md bg-muted p-5">
          <h2 className={`text-2xl font-semibold ${textClass}`}>{content.data.title}</h2>
          <p className={textClass}>{content.data.description}</p>
          <PreviewLink button={content.data.button} />
        </div>
      );
    case "FAQ":
      return (
        <div className="space-y-3">
          <h2 className={`text-2xl font-semibold ${textClass}`}>{content.data.title}</h2>
          {content.data.items.map((item, index) => (
            <details key={index} className="rounded-md border p-3">
              <summary className={`cursor-pointer font-medium ${textClass}`}>
                {item.question}
              </summary>
              <p className={`mt-2 ${textClass}`}>{item.answer}</p>
            </details>
          ))}
        </div>
      );
    case "STATISTICS":
      return (
        <div className="space-y-4">
          <h2 className={`text-2xl font-semibold ${textClass}`}>{content.data.title}</h2>
          <div className="grid gap-3 @sm:grid-cols-2 @lg:grid-cols-3">
            {content.data.items.map((item, index) => (
              <div key={index} className="min-w-0 rounded-md border p-3 text-center">
                <p className={`text-3xl font-bold ${textClass}`}>{item.value}</p>
                <p className={textClass}>{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      );
    case "SPACER":
      return <div aria-hidden="true" className={spacer[content.data.size]} />;
  }
}
export function PagePreview({
  page,
  blocks,
  scope,
}: {
  page: PageDetailData;
  blocks: readonly PageBlockDataResponse[];
  scope: string;
}) {
  const [viewport, setViewport] = useState<Viewport>("Desktop");
  const enabled = blocks.filter((block) => block.isEnabled).sort((a, b) => a.position - b.position);
  return (
    <section aria-label="Page preview" className="min-w-0 space-y-4">
      <p className="text-sm text-muted-foreground">
        Saved content only. Admin preview is not the public website. Links are inactive; load images
        on demand.
      </p>
      <div role="group" aria-label="Preview width" className="flex flex-wrap gap-2">
        {viewports.map((width) => (
          <Button
            key={width}
            type="button"
            variant={viewport === width ? "default" : "outline"}
            aria-pressed={viewport === width}
            onClick={() => setViewport(width)}
          >
            {width}
          </Button>
        ))}
      </div>
      <article
        aria-label="Preview canvas"
        className={`@container mx-auto w-full min-w-0 space-y-4 rounded-lg border bg-background p-4 ${widths[viewport]}`}
      >
        <h1 className={`text-3xl font-bold ${textClass}`}>{page.title}</h1>
        {page.body && <p className={textClass}>{page.body}</p>}
        {!enabled.length && <p className="text-muted-foreground">No enabled blocks to preview.</p>}
        {enabled.map((block) => (
          <section
            key={block.id}
            aria-label={`${block.position + 1}. ${PAGE_BLOCK_REGISTRY[block.content.type].label}`}
            className="min-w-0 space-y-2"
          >
            {!isPageBlockReady(block.content) && (
              <p className="rounded-md border border-dashed p-2 text-sm">
                Incomplete block: {PAGE_BLOCK_REGISTRY[block.content.type].label}
              </p>
            )}
            <BlockContent content={block.content} scope={scope} />
          </section>
        ))}
      </article>
    </section>
  );
}
