"use client";
import { useEffect, useState, type FormEvent } from "react";
import {
  previewTokenSchema,
  revisionPreviewResponseSchema,
  type RevisionPreview,
  type SiteLocale,
  type PageBlockContent,
} from "@corporate-web/contracts";
function Block({ block }: { block: PageBlockContent }) {
  switch (block.type) {
    case "HERO":
    case "CTA":
      return (
        <section className="rounded-lg border p-6">
          <h2 className="text-2xl font-semibold">{block.data.title}</h2>
          <p>{block.data.description}</p>
          {block.data.button && (
            <span className="inline-block rounded border px-4 py-2">{block.data.button.label}</span>
          )}
        </section>
      );
    case "RICH_TEXT":
      return (
        <section className="space-y-3">
          {block.data.sections.map((part, i) =>
            part.kind === "HEADING_2" ? (
              <h2 key={i} className="text-xl font-semibold">
                {part.text}
              </h2>
            ) : part.kind === "HEADING_3" ? (
              <h3 key={i} className="text-lg font-semibold">
                {part.text}
              </h3>
            ) : (
              <p key={i} className="whitespace-pre-wrap">
                {part.text}
              </p>
            ),
          )}
        </section>
      );
    case "IMAGE":
      return (
        <figure className="rounded border p-4">
          <p>{block.data.altText || "Image placeholder"}</p>
          <figcaption>{block.data.caption}</figcaption>
        </figure>
      );
    case "GALLERY":
      return (
        <section className="grid grid-cols-2 gap-3">
          {block.data.images.map((item) => (
            <figure key={item.mediaId} className="rounded border p-4">
              <p>{item.altText || "Image placeholder"}</p>
              <figcaption>{item.caption}</figcaption>
            </figure>
          ))}
        </section>
      );
    case "FEATURES":
      return (
        <section>
          <h2 className="text-xl font-semibold">{block.data.title}</h2>
          {block.data.items.map((item, i) => (
            <article key={i} className="my-2 rounded border p-3">
              <h3 className="font-medium">{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </section>
      );
    case "FAQ":
      return (
        <section>
          <h2 className="text-xl font-semibold">{block.data.title}</h2>
          {block.data.items.map((item, i) => (
            <details key={i} className="my-2 border-b p-2">
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </section>
      );
    case "STATISTICS":
      return (
        <section>
          <h2 className="text-xl font-semibold">{block.data.title}</h2>
          <div className="flex flex-wrap gap-4">
            {block.data.items.map((item, i) => (
              <div key={i} className="rounded border p-4">
                <p className="text-xl font-semibold">{item.value}</p>
                <p>{item.label}</p>
              </div>
            ))}
          </div>
        </section>
      );
    case "SPACER":
      return (
        <div
          aria-hidden="true"
          className={{ SM: "h-4", MD: "h-8", LG: "h-12", XL: "h-16" }[block.data.size]}
        />
      );
  }
}
export function PreviewPanel({ locale }: { locale: SiteLocale }) {
  const [token, setToken] = useState("");
  const [preview, setPreview] = useState<RevisionPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tr = locale === "tr";
  useEffect(() => {
    if (!preview) return;
    const timer = window.setTimeout(
      () => setPreview(null),
      Math.max(0, Date.parse(preview.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [preview]);
  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPreview(null);
    setError("");
    setBusy(true);
    try {
      const parsed = previewTokenSchema.parse(token.trim());
      const response = await fetch("/api/draft-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: parsed, locale }),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error("Preview unavailable");
      const result = revisionPreviewResponseSchema.parse(await response.json()).data;
      if (result.locale !== locale || Date.parse(result.expiresAt) <= Date.now())
        throw new Error("Preview unavailable");
      setPreview(result);
      setToken("");
    } catch {
      setError(
        tr
          ? "Önizleme açılamadı. Token'ı ve dili kontrol edin."
          : "Preview unavailable. Check the token and language.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold">
        {tr ? "Güvenli taslak önizleme" : "Secure draft preview"}
      </h1>
      <p>
        {tr
          ? "Bu içerik yayında değildir. Token yalnızca seçilen dil ve revision sürümü için geçerlidir."
          : "This is not live content. The token is valid only for the selected language and revision version."}
      </p>
      <form onSubmit={resolve} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          Preview token
          <input
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            maxLength={43}
            required
            className="rounded border p-2"
          />
        </label>
        <button type="submit" disabled={busy} className="rounded border px-4 py-2">
          {busy ? "…" : tr ? "Önizle" : "Preview"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <article className="space-y-5 rounded-lg border p-5">
          <p className="text-sm font-medium">
            DRAFT PREVIEW · Revision {preview.number} · v{preview.lockVersion}
          </p>
          <button
            type="button"
            onClick={() => setPreview(null)}
            className="rounded border px-3 py-1"
          >
            {tr ? "Kapat" : "Close"}
          </button>
          <h2 className="text-3xl font-semibold">{preview.page.title}</h2>
          <p className="whitespace-pre-wrap">{preview.page.body}</p>
          {preview.blocks.map((block) =>
            block.content ? (
              <Block key={block.id} block={block.content} />
            ) : (
              <p key={block.id} className="rounded border border-dashed p-4">
                {block.type}: {tr ? "Çeviri eksik" : "Missing translation"}
              </p>
            ),
          )}
        </article>
      )}
    </main>
  );
}
