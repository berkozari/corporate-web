export const permissions = {
  analytics: { read: "analytics:read" },
  monitoring: { read: "monitoring:read" },
  auditLogs: { read: "audit-logs:read" },
  navigation: { read: "navigation:read", create: "navigation:create", update: "navigation:update" },
  contactSubmissions: {
    read: "contact-submissions:read",
    updateStatus: "contact-submissions:update-status",
    addNote: "contact-submissions:add-note",
  },
  jobOpenings: {
    read: "job-openings:read",
    create: "job-openings:create",
    update: "job-openings:update",
    publish: "job-openings:publish",
    delete: "job-openings:delete",
  },
  jobApplications: {
    read: "job-applications:read",
    updateStatus: "job-applications:update-status",
    addNote: "job-applications:add-note",
    downloadCv: "job-applications:download-cv",
  },
  settings: {
    read: "settings:read",
    create: "settings:create",
    update: "settings:update",
    delete: "settings:delete",
  },
  services: {
    read: "services:read",
    create: "services:create",
    update: "services:update",
    delete: "services:delete",
  },
  projects: {
    read: "projects:read",
    create: "projects:create",
    update: "projects:update",
    delete: "projects:delete",
  },
  caseStudies: {
    read: "case-studies:read",
    create: "case-studies:create",
    update: "case-studies:update",
    delete: "case-studies:delete",
  },
  clients: {
    read: "clients:read",
    create: "clients:create",
    update: "clients:update",
    delete: "clients:delete",
  },
  teamMembers: {
    read: "team-members:read",
    create: "team-members:create",
    update: "team-members:update",
    delete: "team-members:delete",
  },
  faqs: {
    read: "faqs:read",
    create: "faqs:create",
    update: "faqs:update",
    delete: "faqs:delete",
  },
  testimonials: {
    read: "testimonials:read",
    create: "testimonials:create",
    update: "testimonials:update",
    delete: "testimonials:delete",
  },
  blogPosts: {
    read: "blog-posts:read",
    create: "blog-posts:create",
    update: "blog-posts:update",
    delete: "blog-posts:delete",
    publish: "blog-posts:publish",
  },
  blogAuthors: {
    read: "blog-authors:read",
    create: "blog-authors:create",
    update: "blog-authors:update",
    delete: "blog-authors:delete",
  },
  blogCategories: {
    read: "blog-categories:read",
    create: "blog-categories:create",
    update: "blog-categories:update",
    delete: "blog-categories:delete",
  },
  blogTags: {
    read: "blog-tags:read",
    create: "blog-tags:create",
    update: "blog-tags:update",
    delete: "blog-tags:delete",
  },
} as const;

export type Permission = {
  [K in keyof typeof permissions]: (typeof permissions)[K][keyof (typeof permissions)[K]];
}[keyof typeof permissions];

const adminPermissions: ReadonlySet<string> = new Set(
  Object.values(permissions).flatMap((group) => Object.values(group)),
);

export function hasPermissions(role: unknown, required: readonly string[]): boolean {
  if (required.length === 0) return false;

  if (role !== "ADMIN") return false;

  return required.every((permission) => adminPermissions.has(permission));
}
