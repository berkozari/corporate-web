import Link from "next/link";
import type { PageBlockContent } from "@corporate-web/contracts";

function ActionLink({ button }: { button: { label: string; href: string } | null }) {
  if (!button) return null;

  const className = "inline-block rounded-md bg-primary px-4 py-2 text-primary-foreground";

  if (button.href.startsWith("/") && !button.href.startsWith("//")) {
    return (
      <Link href={button.href} className={className}>
        {button.label}
      </Link>
    );
  }

  if (button.href.startsWith("https://")) {
    return (
      <a href={button.href} className={className}>
        {button.label}
      </a>
    );
  }

  return null;
}

const spacer = {
  SM: "h-4",
  MD: "h-8",
  LG: "h-16",
  XL: "h-24",
};

function PublicImage({
  mediaId,
  altText,
  caption,
  locale,
  slug,
}: {
  mediaId: string;
  altText: string;
  caption: string;
  locale: string;
  slug: string;
}) {
  const src = `/api/public-media/${encodeURIComponent(locale)}/${encodeURIComponent(slug)}/${encodeURIComponent(mediaId)}`;
  return (
    <figure className="space-y-2">
      {/* Already processed WebP; avoid the Next image optimizer cache so unpublish revokes subsequent access. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={altText}
        loading="lazy"
        decoding="async"
        className="h-auto w-full rounded-md object-contain"
      />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

const galleryColumns = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-4" };

export function PublicBlock({
  content,
  locale,
  slug,
}: {
  content: PageBlockContent;
  locale: string;
  slug: string;
}) {
  switch (content.type) {
    case "HERO":
      return (
        <section className="space-y-4 rounded-lg bg-muted p-6">
          <h2 className="text-3xl font-semibold">{content.data.title}</h2>
          <p>{content.data.description}</p>
          <ActionLink button={content.data.button} />
        </section>
      );

    case "RICH_TEXT":
      return (
        <section className="space-y-3">
          {content.data.sections.map((section, index) => {
            if (section.kind === "HEADING_2") {
              return (
                <h2 key={index} className="text-2xl font-semibold">
                  {section.text}
                </h2>
              );
            }

            if (section.kind === "HEADING_3") {
              return (
                <h3 key={index} className="text-xl font-medium">
                  {section.text}
                </h3>
              );
            }

            return (
              <p key={index} className="whitespace-pre-wrap">
                {section.text}
              </p>
            );
          })}
        </section>
      );

    case "IMAGE":
      return content.data.mediaId ? (
        <PublicImage
          mediaId={content.data.mediaId}
          altText={content.data.altText}
          caption={content.data.caption}
          locale={locale}
          slug={slug}
        />
      ) : null;

    case "GALLERY":
      return (
        <section className={`grid gap-3 ${galleryColumns[content.data.columns]}`}>
          {content.data.images.map((image) => (
            <PublicImage key={image.mediaId} {...image} locale={locale} slug={slug} />
          ))}
        </section>
      );

    case "FEATURES":
      return (
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">{content.data.title}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {content.data.items.map((item, index) => (
              <article key={index} className="space-y-2 rounded-md border p-4">
                <h3 className="font-semibold">{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </section>
      );

    case "CTA":
      return (
        <section className="space-y-4 rounded-lg bg-muted p-6">
          <h2 className="text-2xl font-semibold">{content.data.title}</h2>
          <p>{content.data.description}</p>
          <ActionLink button={content.data.button} />
        </section>
      );

    case "FAQ":
      return (
        <section className="space-y-3">
          <h2 className="text-2xl font-semibold">{content.data.title}</h2>
          {content.data.items.map((item, index) => (
            <details key={index} className="rounded-md border p-4">
              <summary className="cursor-pointer font-medium">{item.question}</summary>
              <p className="mt-2">{item.answer}</p>
            </details>
          ))}
        </section>
      );

    case "STATISTICS":
      return (
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">{content.data.title}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {content.data.items.map((item, index) => (
              <div key={index} className="rounded-md border p-4 text-center">
                <p className="text-3xl font-bold">{item.value}</p>
                <p>{item.label}</p>
              </div>
            ))}
          </div>
        </section>
      );

    case "SPACER":
      return <div aria-hidden="true" className={spacer[content.data.size]} />;
  }
}
