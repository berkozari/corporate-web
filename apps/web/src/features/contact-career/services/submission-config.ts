// Only these public values are passed to the client. Never pass the whole environment.
export type SubmissionConfig = { origin: string; version: string; notice: string };
export function submissionConfig(
  kind: "contact" | "career",
  locale: "en" | "tr",
): SubmissionConfig | null {
  if (process.env.PUBLIC_SUBMISSIONS_ENABLED !== "true") return null;
  const prefix = kind === "contact" ? "CONTACT" : "CAREER";
  const version = process.env[`${prefix}_PRIVACY_NOTICE_VERSION`];
  const notice = process.env[`${prefix}_PRIVACY_NOTICE_${locale.toUpperCase()}`]?.trim();
  if (
    !version ||
    version.length > 64 ||
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/.exec(version)?.[0] !== version ||
    !notice ||
    notice.length > 20000
  )
    return null;
  try {
    const url = new URL(process.env.PUBLIC_SUBMISSION_API_ORIGIN ?? "");
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      !(url.protocol === "https:" || (url.protocol === "http:" && local))
    )
      return null;
    return { origin: url.origin, version, notice };
  } catch {
    return null;
  }
}
