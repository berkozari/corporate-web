"use client";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { recordAnalytics, useAnalyticsLegal } from "@/features/analytics/Analytics";
import {
  CAREER_CV_MAX_BYTES,
  publicContactSubmissionSchema,
  publicJobApplicationSchema,
  contactSubmissionResponseSchema,
  jobApplicationAcceptedSchema,
} from "@corporate-web/contracts";
import type { SubmissionConfig } from "../services/submission-config";
const labels = {
  en: {
    name: "Full name",
    email: "Email",
    phone: "Phone (optional)",
    subject: "Subject",
    message: "Message",
    cover: "Cover letter (optional)",
    cv: "CV (PDF, max. 5 MiB)",
    ack: "I have read the privacy notice.",
    notice: "Privacy notice",
    send: "Send",
    busy: "Sending…",
    success: "Your submission has been received.",
    invalid: "Please check the form fields.",
    invalidApplication: "Please check the form fields and PDF size/type.",
    invalidSubject: "The subject contains invalid characters. Please check the text.",
    stale: "The privacy notice has changed. Reload and read the current notice.",
    duplicate: "A repeated submission was detected. Wait before retrying.",
    limited: "Too many requests. Try again later.",
    closed: "This opening is no longer accepting applications.",
    unavailable: "The service is temporarily unavailable.",
    unknown:
      "The submission could not be confirmed. Do not immediately resubmit; it may have been received.",
  },
  tr: {
    name: "Ad soyad",
    email: "E-posta",
    phone: "Telefon (isteğe bağlı)",
    subject: "Konu",
    message: "Mesaj",
    cover: "Ön yazı (isteğe bağlı)",
    cv: "CV (PDF, en fazla 5 MiB)",
    ack: "Aydınlatma metnini okudum.",
    notice: "Aydınlatma metni",
    send: "Gönder",
    busy: "Gönderiliyor…",
    success: "Talebiniz alındı.",
    invalid: "Lütfen form alanlarını kontrol edin.",
    invalidApplication: "Form alanlarını ve PDF türünü/boyutunu kontrol edin.",
    invalidSubject: "Konu alanı geçersiz karakterler içeriyor. Lütfen metni kontrol edin.",
    stale: "Aydınlatma metni değişti. Sayfayı yenileyip güncel metni okuyun.",
    duplicate: "Tekrarlanan gönderim algılandı. Yeniden denemeden önce bekleyin.",
    limited: "Çok fazla istek. Daha sonra tekrar deneyin.",
    closed: "Bu ilan artık başvuru kabul etmiyor.",
    unavailable: "Hizmet geçici olarak kullanılamıyor.",
    unknown: "Gönderim doğrulanamadı. Talebiniz alınmış olabilir; hemen tekrar göndermeyin.",
  },
};
async function encodePdf(file: File) {
  if (
    file.size < 1 ||
    file.size > CAREER_CV_MAX_BYTES ||
    !file.name.toLowerCase().endsWith(".pdf") ||
    (file.type !== "" && file.type !== "application/pdf")
  )
    throw new Error("Invalid file");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary);
}
export function SubmissionForm({
  locale,
  config,
  jobId,
  analyticsSlug,
}: {
  locale: "en" | "tr";
  config: SubmissionConfig;
  jobId?: string;
  analyticsSlug?: string;
}) {
  const legal = useAnalyticsLegal();
  const t = labels[locale];
  const invalidMessage = jobId ? t.invalidApplication : t.invalid;
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const resultRef = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (!busy && (accepted || blocked)) {
      resultRef.current?.focus();
    }
  }, [accepted, blocked, busy, message]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || blocked || accepted) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const common = {
        fullName: String(data.get("fullName") ?? ""),
        email: String(data.get("email") ?? ""),
        phone: String(data.get("phone") ?? "").trim() || null,
        locale,
        privacyNoticeVersion: config.version,
        privacyNoticeAcknowledged: data.get("ack") === "on",
        website: String(data.get("website") ?? ""),
      };
      let payload: unknown;
      try {
        if (jobId) {
          const file = data.get("cv");
          if (!(file instanceof File)) throw new Error("Missing file");
          payload = publicJobApplicationSchema.parse({
            ...common,
            jobId,
            coverLetter: String(data.get("coverLetter") ?? ""),
            cvBase64: await encodePdf(file),
          });
        } else {
          const result = publicContactSubmissionSchema.safeParse({
            ...common,
            subject: String(data.get("subject") ?? ""),
            message: String(data.get("message") ?? ""),
          });

          if (!result.success) {
            const invalidSubject = result.error.issues.some(
              (issue) => issue.path[0] === "subject" && issue.code === "custom",
            );

            setMessage(invalidSubject ? t.invalidSubject : invalidMessage);

            return;
          }

          payload = result.data;
        }
      } catch {
        setMessage(invalidMessage);
        return;
      }
      const response = await fetch(
        new URL(
          jobId ? "/api/v1/public/job-applications" : "/api/v1/public/contact",
          config.origin,
        ),
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload),
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(30000),
        },
      );
      if (response.status === 201) {
        const parsed = (
          jobId ? jobApplicationAcceptedSchema : contactSubmissionResponseSchema
        ).safeParse(await response.json());
        if (!parsed.success) throw new Error("Unexpected response");
        if (jobId && analyticsSlug)
          recordAnalytics(legal, {
            kind: "JOB_APPLICATION_SUBMITTED",
            locale,
            pageCategory: "CAREER_DETAIL",
            slug: analyticsSlug,
          });
        else if (!jobId)
          recordAnalytics(legal, { kind: "CONTACT_SUBMITTED", locale, pageCategory: "CONTACT" });
        form.reset();
        setAccepted(true);
        setMessage(t.success);
        return;
      }
      let code = "";
      try {
        const error = await response.json();
        if (typeof error?.error?.code === "string") code = error.error.code;
      } catch {
        /* ignore untrusted response body */
      }
      if (response.status === 409 && code.includes("NOTICE")) {
        setMessage(t.stale);
        setBlocked(true);
      } else if (response.status === 409 && code === "CONTACT_DUPLICATE_SUBMISSION") {
        setMessage(t.duplicate);
      } else if (response.status === 429) {
        setMessage(t.limited);
      } else if (response.status === 404 && jobId) {
        setMessage(t.closed);
        setBlocked(true);
      } else if ([400, 413, 415].includes(response.status)) {
        setMessage(invalidMessage);
      } else if (response.status === 403) {
        setMessage(t.unavailable);
      } else {
        setMessage(t.unknown);
        setBlocked(true);
      }
    } catch {
      setMessage(t.unknown);
      setBlocked(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (accepted)
    return (
      <p ref={resultRef} tabIndex={-1} role="status" className="rounded border p-4">
        {t.success}
      </p>
    );
  return (
    <form method="post" aria-busy={busy} className="max-w-2xl space-y-4" onSubmit={submit}>
      <fieldset className="space-y-3" disabled={busy || blocked}>
        <label className="flex flex-col gap-1">
          {t.name}
          <input
            name="fullName"
            autoComplete="name"
            maxLength={120}
            required
            className="rounded border p-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          {t.email}
          <input
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            className="rounded border p-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          {t.phone}
          <input
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={32}
            className="rounded border p-2"
          />
        </label>
        {jobId ? (
          <>
            <label className="flex flex-col gap-1">
              {t.cover}
              <textarea
                name="coverLetter"
                maxLength={5000}
                rows={5}
                className="rounded border p-2"
              />
            </label>
            <label className="flex flex-col gap-1">
              {t.cv}
              <input
                name="cv"
                type="file"
                accept="application/pdf,.pdf"
                required
                className="rounded border p-2"
              />
            </label>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1">
              {t.subject}
              <input name="subject" maxLength={200} required className="rounded border p-2" />
            </label>
            <label className="flex flex-col gap-1">
              {t.message}
              <textarea
                name="message"
                maxLength={5000}
                rows={6}
                required
                className="rounded border p-2"
              />
            </label>
          </>
        )}
        <div hidden aria-hidden="true">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
        </div>
        <section className="space-y-2 rounded border p-3">
          <h2 className="font-semibold">
            {t.notice} ({config.version})
          </h2>
          <p className="max-h-72 overflow-auto break-words whitespace-pre-wrap" tabIndex={0}>
            {config.notice}
          </p>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="ack" required />
            {t.ack}
          </label>
        </section>
        <button
          type="submit"
          className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
        >
          {busy ? t.busy : t.send}
        </button>
      </fieldset>
      {message && (
        <p ref={resultRef} tabIndex={-1} role="alert" className="rounded border p-3">
          {message}
        </p>
      )}
    </form>
  );
}
