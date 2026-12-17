# Database ERD and model inventory

This reference is derived from the committed [Prisma schema](../../apps/api/prisma/schema.prisma) and [migration directory](../../apps/api/prisma/migrations). The snapshot has **55 Prisma models and 27 SQL migrations**. Diagrams use Prisma model names rather than physical table names. Relationship lines summarize cardinality and do not distinguish identifying from non-identifying keys. They show declared foreign keys, not every column, index, check constraint, snapshot reference or application-level association. Cross-domain links are listed in the full FK inventory. SQL migrations and schema remain authoritative.

## Identity and media

```mermaid
erDiagram
    User ||--o{ AuthSession : user
    AuthSession ||--o{ ConsumedRefreshToken : session
    User |o--o{ MediaAsset : uploadedBy
    MediaAsset ||--o{ MediaVariant : mediaAsset
    MediaAsset ||--o{ MediaReference : mediaAsset
```

| Prisma model           | PostgreSQL table          |
| ---------------------- | ------------------------- |
| `User`                 | `users`                   |
| `AuthSession`          | `auth_sessions`           |
| `ConsumedRefreshToken` | `consumed_refresh_tokens` |
| `MediaAsset`           | `media_assets`            |
| `MediaVariant`         | `media_variants`          |
| `MediaReference`       | `media_references`        |

## CMS and publication

```mermaid
erDiagram
    User |o--o{ Page : createdBy
    User |o--o{ Page : updatedBy
    Page ||--o{ PageBlock : page
    Page ||--o{ PageTranslation : page
    PageBlock ||--o{ PageBlockTranslation : block
    Page ||--o{ PageRevision : page
    User |o--o{ PageRevision : createdBy
    PageRevision ||--o{ PublicationEvent : revision
    User |o--o{ PublicationEvent : actor
    PageRevision ||--o{ PagePreviewToken : revision
    PageRevision ||--o{ PublicationOutbox : revision
```

| Prisma model           | PostgreSQL table          |
| ---------------------- | ------------------------- |
| `Page`                 | `pages`                   |
| `PageBlock`            | `page_blocks`             |
| `PageTranslation`      | `page_translations`       |
| `PageBlockTranslation` | `page_block_translations` |
| `PageRevision`         | `page_revisions`          |
| `PublicationEvent`     | `publication_events`      |
| `PagePreviewToken`     | `page_preview_tokens`     |
| `PublicationOutbox`    | `publication_outbox`      |

## Corporate content

```mermaid
erDiagram
    Service ||--o{ ServiceTranslation : service
    Client ||--o{ ClientTranslation : client
    Client |o--o{ Project : client
    Project ||--o{ ProjectTranslation : project
    Project ||--o| CaseStudy : project
    CaseStudy ||--o{ CaseStudyTranslation : caseStudy
    TeamMember ||--o{ TeamMemberTranslation : teamMember
    Faq ||--o{ FaqTranslation : faq
    Client |o--o{ Testimonial : client
    Testimonial ||--o{ TestimonialTranslation : testimonial
```

| Prisma model             | PostgreSQL table           |
| ------------------------ | -------------------------- |
| `Service`                | `services`                 |
| `ServiceTranslation`     | `service_translations`     |
| `Client`                 | `clients`                  |
| `ClientTranslation`      | `client_translations`      |
| `Project`                | `projects`                 |
| `ProjectTranslation`     | `project_translations`     |
| `CaseStudy`              | `case_studies`             |
| `CaseStudyTranslation`   | `case_study_translations`  |
| `TeamMember`             | `team_members`             |
| `TeamMemberTranslation`  | `team_member_translations` |
| `Faq`                    | `faqs`                     |
| `FaqTranslation`         | `faq_translations`         |
| `Testimonial`            | `testimonials`             |
| `TestimonialTranslation` | `testimonial_translations` |

## Blog and discovery

```mermaid
erDiagram
    User |o--o| BlogAuthor : user
    BlogAuthor ||--o{ BlogPost : author
    BlogPost ||--o{ BlogPostTranslation : post
    BlogCategory ||--o{ BlogCategoryTranslation : category
    BlogPost ||--o{ BlogPostCategory : post
    BlogCategory ||--o{ BlogPostCategory : category
    BlogTag ||--o{ BlogTagTranslation : tag
    BlogPost ||--o{ BlogPostTag : post
    BlogTag ||--o{ BlogPostTag : tag
    BlogPost ||--o{ BlogRevision : post
    BlogRevision ||--o{ BlogPublishedLocale : revision
```

| Prisma model              | PostgreSQL table             |
| ------------------------- | ---------------------------- |
| `BlogAuthor`              | `blog_authors`               |
| `BlogPost`                | `blog_posts`                 |
| `BlogPostTranslation`     | `blog_post_translations`     |
| `BlogCategory`            | `blog_categories`            |
| `BlogCategoryTranslation` | `blog_category_translations` |
| `BlogPostCategory`        | `blog_post_categories`       |
| `BlogTag`                 | `blog_tags`                  |
| `BlogTagTranslation`      | `blog_tag_translations`      |
| `BlogPostTag`             | `blog_post_tags`             |
| `BlogRevision`            | `blog_revisions`             |
| `BlogPublishedLocale`     | `blog_published_locales`     |

## Contact and career

```mermaid
erDiagram
    ContactSubmission ||--o{ ContactSubmissionNote : submission
    User |o--o{ ContactSubmissionNote : author
    ContactSubmission ||--o{ ContactSubmissionEvent : submission
    User |o--o{ ContactSubmissionEvent : actor
    JobOpening ||--o{ JobOpeningTranslation : job
    JobOpening ||--o{ JobApplication : job
    JobApplication ||--o| JobApplicationDocument : application
    JobApplication ||--o{ JobApplicationNote : application
    User |o--o{ JobApplicationNote : author
    JobApplication ||--o{ JobApplicationEvent : application
    User |o--o{ JobApplicationEvent : actor
    ContactSubmission |o--o{ EmailOutbox : contact
    JobApplication |o--o{ EmailOutbox : application
```

| Prisma model             | PostgreSQL table            |
| ------------------------ | --------------------------- |
| `ContactSubmission`      | `contact_submissions`       |
| `ContactSubmissionNote`  | `contact_submission_notes`  |
| `ContactSubmissionEvent` | `contact_submission_events` |
| `JobOpening`             | `job_openings`              |
| `JobOpeningTranslation`  | `job_opening_translations`  |
| `JobApplication`         | `job_applications`          |
| `JobApplicationDocument` | `job_application_documents` |
| `JobApplicationNote`     | `job_application_notes`     |
| `JobApplicationEvent`    | `job_application_events`    |
| `EmailOutbox`            | `email_outbox`              |

## Navigation and telemetry

```mermaid
erDiagram
    SystemSetting {
        String id
    }
    AuditLog {
        String id
    }
    AnalyticsEvent {
        String id
    }
    Menu ||--o{ MenuItem : menu
    MenuItem |o--o{ MenuItem : parent
    Page |o--o{ MenuItem : page
    MenuItem ||--o{ MenuItemTranslation : menuItem
```

| Prisma model          | PostgreSQL table         |
| --------------------- | ------------------------ |
| `Menu`                | `menus`                  |
| `MenuItem`            | `menu_items`             |
| `MenuItemTranslation` | `menu_item_translations` |
| `SystemSetting`       | `system_settings`        |
| `AuditLog`            | `audit_logs`             |
| `AnalyticsEvent`      | `analytics_events`       |

## Declared foreign keys

Optional refers to the child relation. The diagrams do not imply that every parent has a child. Composite ownership keys are retained below.

| Child model               | FK fields            | Referenced model    | Referenced fields | Optional |
| ------------------------- | -------------------- | ------------------- | ----------------- | -------- |
| `AuthSession`             | `userId`             | `User`              | `id`              | No       |
| `ConsumedRefreshToken`    | `sessionId`          | `AuthSession`       | `id`              | No       |
| `MediaAsset`              | `uploadedById`       | `User`              | `id`              | Yes      |
| `MediaVariant`            | `mediaAssetId`       | `MediaAsset`        | `id`              | No       |
| `MediaReference`          | `mediaAssetId`       | `MediaAsset`        | `id`              | No       |
| `Page`                    | `createdById`        | `User`              | `id`              | Yes      |
| `Page`                    | `updatedById`        | `User`              | `id`              | Yes      |
| `PageBlock`               | `pageId`             | `Page`              | `id`              | No       |
| `PageTranslation`         | `pageId`             | `Page`              | `id`              | No       |
| `PageBlockTranslation`    | `blockId`            | `PageBlock`         | `id`              | No       |
| `PageRevision`            | `pageId`             | `Page`              | `id`              | No       |
| `PageRevision`            | `createdById`        | `User`              | `id`              | Yes      |
| `PublicationEvent`        | `revisionId`         | `PageRevision`      | `id`              | No       |
| `PublicationEvent`        | `actorId`            | `User`              | `id`              | Yes      |
| `PagePreviewToken`        | `revisionId`         | `PageRevision`      | `id`              | No       |
| `PublicationOutbox`       | `revisionId`         | `PageRevision`      | `id`              | No       |
| `ServiceTranslation`      | `serviceId`          | `Service`           | `id`              | No       |
| `ClientTranslation`       | `clientId`           | `Client`            | `id`              | No       |
| `Project`                 | `clientId`           | `Client`            | `id`              | Yes      |
| `ProjectTranslation`      | `projectId`          | `Project`           | `id`              | No       |
| `CaseStudy`               | `projectId`          | `Project`           | `id`              | No       |
| `CaseStudyTranslation`    | `caseStudyId`        | `CaseStudy`         | `id`              | No       |
| `TeamMemberTranslation`   | `teamMemberId`       | `TeamMember`        | `id`              | No       |
| `FaqTranslation`          | `faqId`              | `Faq`               | `id`              | No       |
| `Testimonial`             | `clientId`           | `Client`            | `id`              | Yes      |
| `TestimonialTranslation`  | `testimonialId`      | `Testimonial`       | `id`              | No       |
| `BlogAuthor`              | `userId`             | `User`              | `id`              | Yes      |
| `BlogPost`                | `authorId`           | `BlogAuthor`        | `id`              | No       |
| `BlogPostTranslation`     | `postId`             | `BlogPost`          | `id`              | No       |
| `BlogCategoryTranslation` | `categoryId`         | `BlogCategory`      | `id`              | No       |
| `BlogPostCategory`        | `postId`             | `BlogPost`          | `id`              | No       |
| `BlogPostCategory`        | `categoryId`         | `BlogCategory`      | `id`              | No       |
| `BlogTagTranslation`      | `tagId`              | `BlogTag`           | `id`              | No       |
| `BlogPostTag`             | `postId`             | `BlogPost`          | `id`              | No       |
| `BlogPostTag`             | `tagId`              | `BlogTag`           | `id`              | No       |
| `BlogRevision`            | `postId`             | `BlogPost`          | `id`              | No       |
| `BlogPublishedLocale`     | `postId, revisionId` | `BlogRevision`      | `postId, id`      | No       |
| `ContactSubmissionNote`   | `submissionId`       | `ContactSubmission` | `id`              | No       |
| `ContactSubmissionNote`   | `authorId`           | `User`              | `id`              | Yes      |
| `ContactSubmissionEvent`  | `submissionId`       | `ContactSubmission` | `id`              | No       |
| `ContactSubmissionEvent`  | `actorId`            | `User`              | `id`              | Yes      |
| `JobOpeningTranslation`   | `jobId`              | `JobOpening`        | `id`              | No       |
| `JobApplication`          | `jobId`              | `JobOpening`        | `id`              | No       |
| `JobApplicationDocument`  | `applicationId`      | `JobApplication`    | `id`              | No       |
| `JobApplicationNote`      | `applicationId`      | `JobApplication`    | `id`              | No       |
| `JobApplicationNote`      | `authorId`           | `User`              | `id`              | Yes      |
| `JobApplicationEvent`     | `applicationId`      | `JobApplication`    | `id`              | No       |
| `JobApplicationEvent`     | `actorId`            | `User`              | `id`              | Yes      |
| `EmailOutbox`             | `contactId`          | `ContactSubmission` | `id`              | Yes      |
| `EmailOutbox`             | `applicationId`      | `JobApplication`    | `id`              | Yes      |
| `MenuItem`                | `menuId`             | `Menu`              | `id`              | No       |
| `MenuItem`                | `menuId, parentId`   | `MenuItem`          | `menuId, id`      | Yes      |
| `MenuItem`                | `pageId`             | `Page`              | `id`              | Yes      |
| `MenuItemTranslation`     | `menuItemId`         | `MenuItem`          | `id`              | No       |

## Important non-FK boundaries

- `MediaReference.ownerKey` is an application-managed reference, not an FK to every possible owner.
- Page revision JSONB snapshots, blog revision data, audit metadata and analytics event context are not expanded into fictitious relations.
- Translation and taxonomy join models use composite identity/uniqueness where defined in the schema; inspect migration SQL for database-only constraints, indexes and triggers.
- Job application documents are private; their storage keys do not imply public media access.
- PostgreSQL logical recovery does not include S3 objects or Redis queues. See [production operations](../production-operations.md).
