import { normalizeRateLimitIp } from "./rate-limit-identity.js";
import { createHmac } from "node:crypto";
import { Redis } from "ioredis";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

const windowSeconds = 900;
const script = `
local wait = 0
for i = 1, #KEYS do
  local n = redis.call('INCR', KEYS[i])
  if n == 1 or redis.call('TTL', KEYS[i]) < 0 then
    redis.call('EXPIRE', KEYS[i], ARGV[1])
  end
  if n > tonumber(ARGV[i+1]) then
    wait = math.max(wait, redis.call('TTL', KEYS[i]), 1)
  end
end
return wait
`;
function key(kind: string, value: string): string {
  const digest = createHmac("sha256", Buffer.from(env.AUTH_CSRF_SECRET, "hex"))
    .update(JSON.stringify([kind, value]))
    .digest("hex");
  return `corporate-web:auth:limit:v1:${kind}:${digest}`;
}
async function consume(
  keys: string[],
  limits: number[],
  redisUrl = env.REDIS_URL,
): Promise<number> {
  const redis = new Redis(redisUrl, {
    lazyConnect: true,
    enableOfflineQueue: false,
    enableReadyCheck: false,
    connectTimeout: 750,
    commandTimeout: 750,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });
  redis.on("error", () => {
    /* handled by command/connect failure below */
  });
  try {
    await redis.connect();
    const result = await redis.eval(script, keys.length, ...keys, windowSeconds, ...limits);
    if (typeof result !== "number" || !Number.isInteger(result) || result < 0)
      throw new Error("Invalid rate limiter result");
    return result;
  } catch {
    throw new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
  } finally {
    redis.disconnect();
  }
}
export function createLoginAttemptLimiter(redisUrl: string) {
  return (ip: string, email: string): Promise<number> =>
    consume(
      [key("login-ip", normalizeRateLimitIp(ip)), key("login-email", email.trim().toLowerCase())],
      [30, 10],
      redisUrl,
    );
}
export function consumeLoginAttempt(ip: string, email: string): Promise<number> {
  return createLoginAttemptLimiter(env.REDIS_URL)(ip, email);
}
export function consumeCsrfRequest(ip: string): Promise<number> {
  return consume([key("csrf-ip", normalizeRateLimitIp(ip))], [60]);
}

export function consumeRefreshAttempt(ip: string): Promise<number> {
  return consume([key("refresh-ip", normalizeRateLimitIp(ip))], [120]);
}

export function consumeSessionMutation(ip: string): Promise<number> {
  return consume([key("session-mutation-ip", normalizeRateLimitIp(ip))], [60]);
}

export function consumeSiteConfigurationRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "site-configuration-write" : "site-configuration-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}
export function consumeLegalConsentRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "site-legal-write" : "site-legal-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}
export function consumePublicSiteRequests(ip: string): Promise<number> {
  return consume([key("public-site-ip", normalizeRateLimitIp(ip))], [600]);
}
export function consumeSettingsMutation(ip: string): Promise<number> {
  return consume([key("settings-mutation-ip", normalizeRateLimitIp(ip))], [60]);
}

export function consumeMediaUpload(ip: string, userId: string): Promise<number> {
  return consume(
    [key("media-upload-ip", normalizeRateLimitIp(ip)), key("media-upload-user", userId)],
    [60, 30],
  );
}

export function consumeMediaLibrary(ip: string, userId: string): Promise<number> {
  return consume(
    [key("media-library-ip", normalizeRateLimitIp(ip)), key("media-library-user", userId)],
    [600, 300],
  );
}

export function consumePageRequests(ip: string, userId: string, write: boolean): Promise<number> {
  const scope = write ? "pages-write" : "pages-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumePublicPageRequests(ip: string): Promise<number> {
  return consume([key("public-pages-ip", normalizeRateLimitIp(ip))], [600]);
}

export function consumeServiceRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "services-write" : "services-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeProjectRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "projects-write" : "projects-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeCaseStudyRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "case-studies-write" : "case-studies-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeTeamMemberRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "team-members-write" : "team-members-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeFaqRequests(ip: string, userId: string, write: boolean): Promise<number> {
  const scope = write ? "faqs-write" : "faqs-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeTestimonialRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "testimonials-write" : "testimonials-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeClientRequests(ip: string, userId: string, write: boolean): Promise<number> {
  const scope = write ? "clients-write" : "clients-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeBlogPostRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "blog-posts-write" : "blog-posts-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeBlogCategoryRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "blog-categories-write" : "blog-categories-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeBlogTagRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "blog-tags-write" : "blog-tags-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeBlogAuthorRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "blog-authors-write" : "blog-authors-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}
export function consumePublicSearchRequests(ip: string): Promise<number> {
  return consume([key("public-search-ip", normalizeRateLimitIp(ip))], [60]);
}
export function consumePublicBlogRequests(ip: string): Promise<number> {
  return consume([key("public-blog-ip", normalizeRateLimitIp(ip))], [600]);
}

export function consumePublicContactRequests(ip: string): Promise<number> {
  return consume([key("public-contact-ip", normalizeRateLimitIp(ip))], [20]);
}

export function consumeContactManagementRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "contact-management-write" : "contact-management-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [60, 30] : [600, 300],
  );
}

export function consumeJobOpeningManagementRequests(
  ip: string,
  userId: string,
  write: boolean,
): Promise<number> {
  const scope = write ? "job-opening-write" : "job-opening-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    write ? [120, 60] : [600, 300],
  );
}
export function consumePublicJobOpeningRequests(ip: string): Promise<number> {
  return consume([key("public-job-opening-ip", normalizeRateLimitIp(ip))], [300]);
}

export function consumeCareerUploadAttempts(ip: string): Promise<number> {
  return consume(
    [key("career-upload-ip", normalizeRateLimitIp(ip)), key("career-upload-global", "all")],
    [10, 60],
  );
}
export function consumeCareerEmailRequests(email: string): Promise<number> {
  return consume([key("career-upload-email", email.trim().toLowerCase())], [3]);
}
export function consumeJobApplicationManagementRequests(
  ip: string,
  userId: string,
  write: boolean,
  download: boolean,
): Promise<number> {
  const scope = download
    ? "job-application-download"
    : write
      ? "job-application-write"
      : "job-application-read";
  return consume(
    [key(`${scope}-ip`, normalizeRateLimitIp(ip)), key(`${scope}-user`, userId)],
    download || write ? [60, 30] : [600, 300],
  );
}

// Proxy traffic shares a source-IP bucket; the separate global ceiling bounds writes.
export function consumePublicAnalyticsRequests(ip: string): Promise<number> {
  return consume(
    [key("analytics-ip", normalizeRateLimitIp(ip)), key("analytics-global", "all")],
    [600, 3000],
  );
}

export function consumeAnalyticsReportRequests(ip: string, userId: string): Promise<number> {
  return consume(
    [key("analytics-report-ip", normalizeRateLimitIp(ip)), key("analytics-report-user", userId)],
    [180, 60],
  );
}

export function consumeAuditLogRequests(ip: string, userId: string): Promise<number> {
  return consume(
    [key("audit-logs-ip", normalizeRateLimitIp(ip)), key("audit-logs-user", userId)],
    [300, 120],
  );
}
