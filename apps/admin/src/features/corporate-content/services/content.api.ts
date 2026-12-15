import { z } from "zod";
import {
  corporateContentIdSchema,
  createServiceSchema,
  updateServiceSchema,
  serviceListQuerySchema,
  serviceListResponseSchema,
  serviceDetailResponseSchema,
  serviceTranslationInputSchema,
  serviceTranslationListResponseSchema,
  serviceTranslationResponseSchema,
  serviceMediaSchema,
  serviceMediaResponseSchema,
  createProjectSchema,
  updateProjectSchema,
  projectListQuerySchema,
  projectListResponseSchema,
  projectDetailResponseSchema,
  projectTranslationInputSchema,
  projectTranslationListResponseSchema,
  projectTranslationResponseSchema,
  projectMediaSchema,
  projectMediaResponseSchema,
  createCaseStudySchema,
  updateCaseStudySchema,
  caseStudyListQuerySchema,
  caseStudyListResponseSchema,
  caseStudyDetailResponseSchema,
  caseStudyTranslationInputSchema,
  caseStudyTranslationListResponseSchema,
  caseStudyTranslationResponseSchema,
  caseStudyMediaSchema,
  caseStudyMediaResponseSchema,
  createTeamMemberSchema,
  updateTeamMemberSchema,
  teamMemberListQuerySchema,
  teamMemberListResponseSchema,
  teamMemberDetailResponseSchema,
  teamMemberTranslationInputSchema,
  teamMemberTranslationListResponseSchema,
  teamMemberTranslationResponseSchema,
  teamMemberMediaSchema,
  teamMemberMediaResponseSchema,
  createFaqSchema,
  updateFaqSchema,
  faqListQuerySchema,
  faqListResponseSchema,
  faqDetailResponseSchema,
  faqTranslationInputSchema,
  faqTranslationListResponseSchema,
  faqTranslationResponseSchema,
  createTestimonialSchema,
  updateTestimonialSchema,
  testimonialListQuerySchema,
  testimonialListResponseSchema,
  testimonialDetailResponseSchema,
  testimonialTranslationInputSchema,
  testimonialTranslationListResponseSchema,
  testimonialTranslationResponseSchema,
  createClientSchema,
  updateClientSchema,
  clientListQuerySchema,
  clientListResponseSchema,
  clientDetailResponseSchema,
  clientTranslationInputSchema,
  clientTranslationListResponseSchema,
  clientTranslationResponseSchema,
  clientMediaSchema,
  clientMediaResponseSchema,
  type PaginationMeta,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { queryKeys } from "@/lib/query-keys";

export type ContentKind =
  "services" | "projects" | "case-studies" | "team-members" | "faqs" | "testimonials" | "clients";
export type RelationKind = "clients" | "projects";
export type TextField =
  | "title"
  | "slug"
  | "summary"
  | "body"
  | "problem"
  | "solution"
  | "outcome"
  | "name"
  | "role"
  | "bio"
  | "question"
  | "answer"
  | "authorName"
  | "authorRole"
  | "quote"
  | "description";
export type TextValues = Partial<Record<TextField, string>>;
export type ContentSummary = TextValues & {
  id: string;
  position: number;
  isVisible: boolean;
  isFeatured: boolean;
  clientId?: string | null;
  projectId?: string;
  updatedAt: string;
};
export type ContentDetail = ContentSummary;
export type Translation = TextValues & { locale: "tr" };
type Envelope<T> = { success: true; data: T };
type ListEnvelope<T> = Envelope<T[]> & { meta: { pagination: PaginationMeta } };
export type ListParams = Record<string, string | number | boolean | undefined>;
// Keep the existing internal image slot for all single-image editors. Wire keys differ by module.
type Media = { coverMediaId: string | null };
type MediaConfig = {
  field: "coverMediaId" | "photoMediaId" | "logoMediaId";
  label: string;
  select: string;
  remove: string;
  save: string;
  empty: string;
  changed: string;
  saved: string;
  input: z.ZodType;
  response: z.ZodType<Envelope<Media>>;
};
const coverLabels = {
  label: "Cover image",
  select: "Select cover image",
  remove: "Remove cover",
  save: "Save cover",
  empty: "No cover image selected",
  changed: "Unsaved cover change",
  saved: "Cover image saved.",
};
const titleSort = ["position", "title", "slug", "createdAt", "updatedAt"] as const;
export type ContentConfig = {
  label: string;
  singular: string;
  fields: readonly TextField[];
  translationFields?: readonly TextField[];
  primaryField: TextField;
  secondaryField?: TextField;
  listHeading: string;
  sortFields: readonly string[];
  relation?: {
    kind: RelationKind;
    field: "clientId" | "projectId";
    label: string;
    required: boolean;
    immutable: boolean;
  };
  create: z.ZodType;
  update: z.ZodType;
  query: z.ZodType<ListParams>;
  list: z.ZodType<ListEnvelope<ContentSummary>>;
  detail: z.ZodType<Envelope<ContentDetail>>;
  translationInput: z.ZodType;
  translationList: z.ZodType<Envelope<Translation[]>>;
  translation: z.ZodType<Envelope<Translation>>;
  media?: MediaConfig;
};
export const contentConfig: Record<ContentKind, ContentConfig> = {
  services: {
    label: "Services",
    singular: "service",
    fields: ["title", "slug", "summary", "body"],
    create: createServiceSchema,
    update: updateServiceSchema,
    query: serviceListQuerySchema,
    list: serviceListResponseSchema,
    detail: serviceDetailResponseSchema,
    translationInput: serviceTranslationInputSchema,
    translationList: serviceTranslationListResponseSchema,
    translation: serviceTranslationResponseSchema,
    primaryField: "title",
    secondaryField: "slug",
    listHeading: "Title / Slug",
    sortFields: titleSort,
    media: {
      ...coverLabels,
      field: "coverMediaId",
      input: serviceMediaSchema,
      response: serviceMediaResponseSchema,
    },
  },
  projects: {
    label: "Projects & Portfolio",
    singular: "project",
    fields: ["title", "slug", "summary", "body"],
    relation: {
      kind: "clients",
      field: "clientId",
      label: "Client",
      required: false,
      immutable: false,
    },
    create: createProjectSchema,
    update: updateProjectSchema,
    query: projectListQuerySchema,
    list: projectListResponseSchema,
    detail: projectDetailResponseSchema,
    translationInput: projectTranslationInputSchema,
    translationList: projectTranslationListResponseSchema,
    translation: projectTranslationResponseSchema,
    primaryField: "title",
    secondaryField: "slug",
    listHeading: "Title / Slug",
    sortFields: titleSort,
    media: {
      ...coverLabels,
      field: "coverMediaId",
      input: projectMediaSchema,
      response: projectMediaResponseSchema,
    },
  },
  "case-studies": {
    label: "Case Studies",
    singular: "case study",
    fields: ["title", "slug", "problem", "solution", "outcome"],
    relation: {
      kind: "projects",
      field: "projectId",
      label: "Project",
      required: true,
      immutable: true,
    },
    create: createCaseStudySchema,
    update: updateCaseStudySchema,
    query: caseStudyListQuerySchema,
    list: caseStudyListResponseSchema,
    detail: caseStudyDetailResponseSchema,
    translationInput: caseStudyTranslationInputSchema,
    translationList: caseStudyTranslationListResponseSchema,
    translation: caseStudyTranslationResponseSchema,
    primaryField: "title",
    secondaryField: "slug",
    listHeading: "Title / Slug",
    sortFields: titleSort,
    media: {
      ...coverLabels,
      field: "coverMediaId",
      input: caseStudyMediaSchema,
      response: caseStudyMediaResponseSchema,
    },
  },
  "team-members": {
    label: "Team Members",
    singular: "team member",
    fields: ["name", "role", "bio"],
    translationFields: ["role", "bio"],
    primaryField: "name",
    secondaryField: "role",
    listHeading: "Name / Role",
    sortFields: ["position", "name", "role", "createdAt", "updatedAt"],
    create: createTeamMemberSchema,
    update: updateTeamMemberSchema,
    query: teamMemberListQuerySchema,
    list: teamMemberListResponseSchema,
    detail: teamMemberDetailResponseSchema,
    translationInput: teamMemberTranslationInputSchema,
    translationList: teamMemberTranslationListResponseSchema,
    translation: teamMemberTranslationResponseSchema,
    media: {
      field: "photoMediaId",
      label: "Profile photo",
      select: "Select profile photo",
      remove: "Remove profile photo",
      save: "Save profile photo",
      empty: "No profile photo selected",
      changed: "Unsaved profile photo change",
      saved: "Profile photo saved.",
      input: teamMemberMediaSchema,
      response: teamMemberMediaResponseSchema.transform((result) => ({
        success: result.success,
        data: { coverMediaId: result.data.photoMediaId },
      })),
    },
  },
  faqs: {
    label: "FAQs",
    singular: "FAQ",
    fields: ["question", "answer"],
    primaryField: "question",
    listHeading: "Question",
    sortFields: ["position", "question", "createdAt", "updatedAt"],
    create: createFaqSchema,
    update: updateFaqSchema,
    query: faqListQuerySchema,
    list: faqListResponseSchema,
    detail: faqDetailResponseSchema,
    translationInput: faqTranslationInputSchema,
    translationList: faqTranslationListResponseSchema,
    translation: faqTranslationResponseSchema,
  },
  testimonials: {
    label: "Testimonials",
    singular: "testimonial",
    fields: ["authorName", "authorRole", "quote"],
    translationFields: ["authorRole", "quote"],
    primaryField: "authorName",
    secondaryField: "authorRole",
    listHeading: "Author / Role",
    sortFields: ["position", "authorName", "authorRole", "createdAt", "updatedAt"],
    relation: {
      kind: "clients",
      field: "clientId",
      label: "Client",
      required: false,
      immutable: false,
    },
    create: createTestimonialSchema,
    update: updateTestimonialSchema,
    query: testimonialListQuerySchema,
    list: testimonialListResponseSchema,
    detail: testimonialDetailResponseSchema,
    translationInput: testimonialTranslationInputSchema,
    translationList: testimonialTranslationListResponseSchema,
    translation: testimonialTranslationResponseSchema,
  },
  clients: {
    label: "Clients",
    singular: "client",
    fields: ["name", "description"],
    primaryField: "name",
    listHeading: "Name",
    sortFields: ["position", "name", "createdAt", "updatedAt"],
    create: createClientSchema,
    update: updateClientSchema,
    query: clientListQuerySchema,
    list: clientListResponseSchema,
    detail: clientDetailResponseSchema,
    translationInput: clientTranslationInputSchema,
    translationList: clientTranslationListResponseSchema,
    translation: clientTranslationResponseSchema,
    media: {
      field: "logoMediaId",
      label: "Client logo",
      select: "Select logo",
      remove: "Remove logo",
      save: "Save logo",
      empty: "No logo selected",
      changed: "Unsaved logo change",
      saved: "Client logo saved.",
      input: clientMediaSchema,
      response: clientMediaResponseSchema.transform((result) => ({
        success: result.success,
        data: { coverMediaId: result.data.logoMediaId },
      })),
    },
  },
};
export function recordLabel(kind: ContentKind, record: ContentSummary): string {
  return record[contentConfig[kind].primaryField] ?? record.id;
}
export const contentKeys = {
  root: (scope: string) => [...queryKeys.session.scope(scope), "corporate-content"] as const,
  list: (scope: string, kind: ContentKind, params: ListParams) =>
    [...contentKeys.root(scope), kind, "list", params] as const,
  editor: (scope: string, kind: ContentKind, id: string) =>
    [...contentKeys.root(scope), kind, "editor", id] as const,
  relations: (scope: string, kind: RelationKind, params: ListParams) =>
    [...contentKeys.root(scope), kind, "relations", params] as const,
  relation: (scope: string, kind: RelationKind, id: string | null) =>
    [...contentKeys.root(scope), kind, "relation", id] as const,
};
const base = (kind: ContentKind | RelationKind) => `/admin/${kind}`;
const path = (kind: ContentKind | RelationKind, id: string) =>
  `${base(kind)}/${corporateContentIdSchema.parse(id)}`;
export function listContent(kind: ContentKind, params: ListParams, signal: AbortSignal) {
  const config = contentConfig[kind];
  return authenticatedRequest(base(kind), config.list, {
    params: config.query.parse(params),
    signal,
  });
}
export async function getEditor(kind: ContentKind, id: string, signal: AbortSignal) {
  const config = contentConfig[kind];
  const endpoint = path(kind, id);
  const [detail, translations, media] = await Promise.all([
    authenticatedRequest(endpoint, config.detail, { signal }),
    authenticatedRequest(`${endpoint}/translations`, config.translationList, { signal }),
    config.media
      ? authenticatedRequest(`${endpoint}/media`, config.media.response, { signal })
      : Promise.resolve(null),
  ]);
  return {
    detail: detail.data,
    translation: translations.data.find((value) => value.locale === "tr") ?? null,
    coverMediaId: media?.data.coverMediaId ?? null,
  };
}
export type EditorData = Awaited<ReturnType<typeof getEditor>>;
export function createContent(kind: ContentKind, data: unknown) {
  const config = contentConfig[kind];
  return authenticatedRequest(base(kind), config.detail, {
    method: "POST",
    data: config.create.parse(data),
  });
}
export function updateContent(kind: ContentKind, id: string, data: unknown) {
  const config = contentConfig[kind];
  return authenticatedRequest(path(kind, id), config.detail, {
    method: "PATCH",
    data: config.update.parse(data),
  });
}
export function deleteContent(kind: ContentKind, id: string) {
  return authenticatedRequest(path(kind, id), z.undefined(), { method: "DELETE" });
}
export function saveTranslation(kind: ContentKind, id: string, data: unknown) {
  const config = contentConfig[kind];
  return authenticatedRequest(`${path(kind, id)}/translations/tr`, config.translation, {
    method: "PUT",
    data: config.translationInput.parse(data),
  });
}
export function deleteTranslation(kind: ContentKind, id: string) {
  return authenticatedRequest(`${path(kind, id)}/translations/tr`, z.undefined(), {
    method: "DELETE",
  });
}
export function saveCover(kind: ContentKind, id: string, coverMediaId: string | null) {
  const media = contentConfig[kind].media;
  if (!media) throw new Error("This content type does not support media.");
  return authenticatedRequest(`${path(kind, id)}/media`, media.response, {
    method: "PATCH",
    data: media.input.parse({ [media.field]: coverMediaId }),
  });
}
export async function listRelations(kind: RelationKind, params: ListParams, signal: AbortSignal) {
  if (kind === "clients") {
    const result = await authenticatedRequest(base(kind), clientListResponseSchema, {
      params: clientListQuerySchema.parse(params),
      signal,
    });
    return {
      items: result.data.map((item) => ({ id: item.id, label: item.name })),
      pagination: result.meta.pagination,
    };
  }
  const result = await listContent("projects", params, signal);
  return {
    items: result.data.map((item) => ({ id: item.id, label: `${item.title} (${item.slug})` })),
    pagination: result.meta.pagination,
  };
}
export async function getRelation(kind: RelationKind, id: string, signal: AbortSignal) {
  if (kind === "clients")
    return (await authenticatedRequest(path(kind, id), clientDetailResponseSchema, { signal })).data
      .name;
  const result = await authenticatedRequest(path(kind, id), projectDetailResponseSchema, {
    signal,
  });
  return `${result.data.title} (${result.data.slug})`;
}
