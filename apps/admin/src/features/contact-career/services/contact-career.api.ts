import { z } from "zod";
import * as c from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { authStore } from "@/stores/auth.store";
import { sessionService } from "@/features/auth/services/session.service";
import { activeScope } from "@/features/corporate-content/utils/content-editor";
import { env } from "@/config/env";

export type ManagementKind = "contact-submissions" | "job-openings" | "job-applications";
export type InboxKind = Exclude<ManagementKind, "job-openings">;
export type JobDetail = z.infer<typeof c.jobOpeningAdminDetailSchema>;
export type InboxDetail =
  z.infer<typeof c.contactManagementDetailSchema> | z.infer<typeof c.jobApplicationDetailSchema>;
export type JobContent = z.infer<typeof c.jobOpeningContentSchema>;
export type ListRow = { id: string; label: string; status: string; createdAt: string };
export type Filters = {
  status: string;
  locale: string;
  employmentType: string;
  workplaceType: string;
  jobId: string;
};
export const blankFilters: Filters = {
  status: "",
  locale: "",
  employmentType: "",
  workplaceType: "",
  jobId: "",
};
const base = (kind: ManagementKind) => `/admin/${kind}`;
const path = (kind: ManagementKind, id: string) => `${base(kind)}/${z.uuid().parse(id)}`;
const optional = (value: string) => value || undefined;
export async function listManagement(
  kind: ManagementKind,
  filters: Filters,
  page: number,
  signal: AbortSignal,
) {
  const pagination = { page: String(page), limit: "20" };
  if (kind === "job-openings") {
    const result = await authenticatedRequest(base(kind), c.jobOpeningAdminListResponseSchema, {
      params: c.jobOpeningAdminListQuerySchema.parse({
        ...pagination,
        status: optional(filters.status),
        employmentType: optional(filters.employmentType),
        workplaceType: optional(filters.workplaceType),
      }),
      signal,
    });
    return {
      rows: result.data.map((r): ListRow => ({
        id: r.id,
        label: r.title,
        status: r.status,
        createdAt: r.createdAt,
      })),
      pagination: result.meta.pagination,
    };
  }
  if (kind === "contact-submissions") {
    const result = await authenticatedRequest(base(kind), c.contactManagementListResponseSchema, {
      params: c.contactManagementListQuerySchema.parse({
        ...pagination,
        status: optional(filters.status),
        locale: optional(filters.locale),
      }),
      signal,
    });
    return {
      rows: result.data.map((r): ListRow => ({
        id: r.id,
        label: r.subject,
        status: r.status,
        createdAt: r.createdAt,
      })),
      pagination: result.meta.pagination,
    };
  }
  const result = await authenticatedRequest(base(kind), c.jobApplicationListResponseSchema, {
    params: c.jobApplicationListQuerySchema.parse({
      ...pagination,
      status: optional(filters.status),
      locale: optional(filters.locale),
      jobId: optional(filters.jobId),
    }),
    signal,
  });
  return {
    rows: result.data.map((r): ListRow => ({
      id: r.id,
      label: r.id,
      status: r.status,
      createdAt: r.createdAt,
    })),
    pagination: result.meta.pagination,
  };
}
export async function getJob(id: string, signal: AbortSignal) {
  const data = (
    await authenticatedRequest(path("job-openings", id), c.jobOpeningAdminDetailResponseSchema, {
      signal,
    })
  ).data;
  if (data.id !== id) throw new Error("Invalid job identity");
  return data;
}
export async function getInbox(
  kind: InboxKind,
  id: string,
  signal: AbortSignal,
): Promise<InboxDetail> {
  const data =
    kind === "contact-submissions"
      ? (
          await authenticatedRequest(path(kind, id), c.contactManagementDetailResponseSchema, {
            signal,
          })
        ).data
      : (
          await authenticatedRequest(path(kind, id), c.jobApplicationDetailResponseSchema, {
            signal,
          })
        ).data;
  if (data.id !== id) throw new Error("Invalid record identity");
  return data;
}
export async function getNotes(kind: InboxKind, id: string, page: number, signal: AbortSignal) {
  const params = c.contactManagementPageQuerySchema.parse({ page: String(page), limit: "20" });
  const endpoint = `${path(kind, id)}/notes`;
  const result =
    kind === "contact-submissions"
      ? await authenticatedRequest(endpoint, c.contactManagementNotesResponseSchema, {
          params,
          signal,
        })
      : await authenticatedRequest(endpoint, c.jobApplicationNotesResponseSchema, {
          params,
          signal,
        });
  if (
    result.data.some((row) => ("submissionId" in row ? row.submissionId : row.applicationId) !== id)
  )
    throw new Error("Invalid note owner");
  return result;
}
export async function getEvents(kind: InboxKind, id: string, page: number, signal: AbortSignal) {
  const params = c.contactManagementPageQuerySchema.parse({ page: String(page), limit: "20" });
  const endpoint = `${path(kind, id)}/events`;
  const result =
    kind === "contact-submissions"
      ? await authenticatedRequest(endpoint, c.contactManagementEventsResponseSchema, {
          params,
          signal,
        })
      : await authenticatedRequest(endpoint, c.jobApplicationEventsResponseSchema, {
          params,
          signal,
        });
  if (
    result.data.some((row) => ("submissionId" in row ? row.submissionId : row.applicationId) !== id)
  )
    throw new Error("Invalid event owner");
  return result;
}
export async function changeInboxStatus(
  kind: InboxKind,
  id: string,
  version: number,
  status: string,
) {
  const endpoint = `${path(kind, id)}/status`;
  if (kind === "contact-submissions")
    return authenticatedRequest(endpoint, c.contactManagementDetailResponseSchema, {
      method: "PATCH",
      data: c.contactStatusCommandSchema.parse({ expectedVersion: version, status }),
    });
  return authenticatedRequest(endpoint, c.jobApplicationDetailResponseSchema, {
    method: "PATCH",
    data: c.jobApplicationStatusCommandSchema.parse({ expectedVersion: version, status }),
  });
}
export async function addNote(kind: InboxKind, id: string, body: string) {
  const endpoint = `${path(kind, id)}/notes`;
  if (kind === "contact-submissions")
    return authenticatedRequest(endpoint, c.contactManagementNoteResponseSchema, {
      method: "POST",
      data: c.createContactNoteSchema.parse({ body }),
    });
  return authenticatedRequest(endpoint, c.jobApplicationNoteResponseSchema, {
    method: "POST",
    data: c.jobApplicationNoteInputSchema.parse({ body }),
  });
}
export async function saveJob(current: JobDetail | null, input: unknown) {
  const result = current
    ? await authenticatedRequest(
        path("job-openings", current.id),
        c.jobOpeningAdminDetailResponseSchema,
        {
          method: "PUT",
          data: c.replaceJobOpeningSchema.parse({
            ...c.createJobOpeningSchema.parse(input),
            expectedVersion: current.version,
          }),
        },
      )
    : await authenticatedRequest(base("job-openings"), c.jobOpeningAdminDetailResponseSchema, {
        method: "POST",
        data: c.createJobOpeningSchema.parse(input),
      });
  if (current && result.data.id !== current.id) throw new Error("Invalid job identity");
  return result.data;
}
export async function saveTranslation(job: JobDetail, input: unknown) {
  return authenticatedRequest(
    `${path("job-openings", job.id)}/translations/tr`,
    c.jobOpeningAdminDetailResponseSchema,
    {
      method: "PUT",
      data: c.replaceJobOpeningTranslationSchema.parse({
        ...c.jobOpeningTranslationInputSchema.parse(input),
        expectedVersion: job.version,
      }),
    },
  );
}
export async function removeTranslation(job: JobDetail) {
  return authenticatedRequest(
    `${path("job-openings", job.id)}/translations/tr`,
    c.jobOpeningAdminDetailResponseSchema,
    { method: "DELETE", data: { expectedVersion: job.version } },
  );
}
export async function changeJobStatus(job: JobDetail, status: string) {
  return authenticatedRequest(
    `${path("job-openings", job.id)}/status`,
    c.jobOpeningAdminDetailResponseSchema,
    {
      method: "PATCH",
      data: c.jobOpeningStatusCommandSchema.parse({ expectedVersion: job.version, status }),
    },
  );
}
export async function deleteJob(job: JobDetail) {
  return authenticatedRequest(path("job-openings", job.id), z.undefined(), {
    method: "DELETE",
    data: { expectedVersion: job.version },
  });
}
export async function downloadCv(id: string, scope: string, signal: AbortSignal) {
  if (!activeScope(scope) || !sessionService.observeBoundary()) throw new Error("Session changed");
  if ((authStore.getState().session?.expiresAt ?? 0) <= Date.now() + 30_000)
    await sessionService.refreshSession();
  const session = authStore.getState().session;
  if (
    !session ||
    !activeScope(scope) ||
    !sessionService.observeBoundary() ||
    session.expiresAt <= Date.now()
  )
    throw new Error("Session changed");
  const generation = authStore.getState().generation;
  const assertSession = () => {
    signal.throwIfAborted();
    if (
      !sessionService.observeBoundary() ||
      !activeScope(scope) ||
      generation !== authStore.getState().generation
    )
      throw new Error("Session changed");
  };
  const response = await fetch(`${env.apiBaseUrl}${path("job-applications", id)}/cv`, {
    headers: { Authorization: `Bearer ${session.accessToken}`, Accept: "application/pdf" },
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  });
  const size = Number(response.headers.get("content-length"));
  if (
    !response.ok ||
    response.headers.get("content-type") !== "application/pdf" ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > c.CAREER_CV_MAX_BYTES ||
    !response.body
  ) {
    await response.body?.cancel();
    throw new Error("CV unavailable");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  try {
    for (;;) {
      assertSession();
      const result = await reader.read();
      if (result.done) break;
      total += result.value.length;
      if (total > size) throw new Error("Invalid CV length");
      chunks.push(new Uint8Array(result.value));
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  assertSession();
  if (total !== size) throw new Error("Invalid CV length");
  const url = URL.createObjectURL(new Blob(chunks, { type: "application/pdf" }));
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "cv.pdf";
    anchor.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
