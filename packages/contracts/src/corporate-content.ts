import { z } from "zod";

const withoutNull = (value: string) => !value.includes(String.fromCharCode(0));
const label = z.string().trim().min(1).max(255).refine(withoutNull);
const short = z.string().max(500).refine(withoutNull).default("");
const text = z.string().max(100_000).refine(withoutNull).default("");
const requiredText = z
  .string()
  .min(1)
  .max(100_000)
  .refine(withoutNull)
  .refine((value) => value.trim().length > 0);
export const corporateContentIdSchema = z.uuid();
export const corporateContentSlugSchema = z
  .string()
  .max(150)
  .refine((value) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.exec(value)?.[0] === value);
export const corporateContentLocaleSchema = z.literal("tr");
export const corporateContentEditorialSchema = z.strictObject({
  position: z.number().int().min(0).max(2_147_483_647).default(0),
  isVisible: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
});

export const serviceContentSchema = z.strictObject({
  title: label,
  slug: corporateContentSlugSchema,
  summary: short,
  body: text,
});
export const serviceTranslationInputSchema = serviceContentSchema.extend({
  locale: corporateContentLocaleSchema,
});
export const createServiceSchema = serviceContentSchema.extend({
  ...corporateContentEditorialSchema.shape,
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type ServiceTranslationInput = z.infer<typeof serviceTranslationInputSchema>;

export const clientContentSchema = z.strictObject({
  name: label,
  description: text,
});
export const clientTranslationInputSchema = clientContentSchema.extend({
  locale: corporateContentLocaleSchema,
});
export const createClientSchema = clientContentSchema.extend({
  ...corporateContentEditorialSchema.shape,
});
export type CreateClientInput = z.infer<typeof createClientSchema>;
export type ClientTranslationInput = z.infer<typeof clientTranslationInputSchema>;

export const projectContentSchema = z.strictObject({
  title: label,
  slug: corporateContentSlugSchema,
  summary: short,
  body: text,
});
export const projectTranslationInputSchema = projectContentSchema.extend({
  locale: corporateContentLocaleSchema,
});
export const createProjectSchema = projectContentSchema.extend({
  ...corporateContentEditorialSchema.shape,
  clientId: corporateContentIdSchema.nullable().default(null),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type ProjectTranslationInput = z.infer<typeof projectTranslationInputSchema>;

export const caseStudyContentSchema = z.strictObject({
  title: label,
  slug: corporateContentSlugSchema,
  problem: text,
  solution: text,
  outcome: text,
});
export const caseStudyTranslationInputSchema = caseStudyContentSchema.extend({
  locale: corporateContentLocaleSchema,
});
export const createCaseStudySchema = caseStudyContentSchema.extend({
  ...corporateContentEditorialSchema.shape,
  projectId: corporateContentIdSchema,
});
export type CreateCaseStudyInput = z.infer<typeof createCaseStudySchema>;
export type CaseStudyTranslationInput = z.infer<typeof caseStudyTranslationInputSchema>;

export const teamMemberContentSchema = z.strictObject({
  role: label,
  bio: text,
});
export const teamMemberTranslationInputSchema = teamMemberContentSchema.extend({
  locale: corporateContentLocaleSchema,
});
export const createTeamMemberSchema = teamMemberContentSchema.extend({
  ...corporateContentEditorialSchema.shape,
  name: label,
});
export type CreateTeamMemberInput = z.infer<typeof createTeamMemberSchema>;
export type TeamMemberTranslationInput = z.infer<typeof teamMemberTranslationInputSchema>;

export const faqContentSchema = z.strictObject({
  question: label,
  answer: requiredText,
});
export const faqTranslationInputSchema = faqContentSchema.extend({
  locale: corporateContentLocaleSchema,
});
export const createFaqSchema = faqContentSchema.extend({
  ...corporateContentEditorialSchema.shape,
});
export type CreateFaqInput = z.infer<typeof createFaqSchema>;
export type FaqTranslationInput = z.infer<typeof faqTranslationInputSchema>;

export const testimonialContentSchema = z.strictObject({
  quote: requiredText,
  authorRole: short,
});
export const testimonialTranslationInputSchema = testimonialContentSchema.extend({
  locale: corporateContentLocaleSchema,
});
export const createTestimonialSchema = testimonialContentSchema.extend({
  ...corporateContentEditorialSchema.shape,
  authorName: label,
  clientId: corporateContentIdSchema.nullable().default(null),
});
export type CreateTestimonialInput = z.infer<typeof createTestimonialSchema>;
export type TestimonialTranslationInput = z.infer<typeof testimonialTranslationInputSchema>;
