import { monitoringPaths } from "./monitoring.openapi.js";
import { analyticsReportPaths } from "./analytics-report.openapi.js";
import { analyticsPaths } from "./analytics.openapi.js";
import { auditLogPaths } from "./audit-log.openapi.js";
import { publicSitePaths } from "./public-site.openapi.js";
import { siteConfigurationPaths } from "./site-configuration.openapi.js";
import { jobApplicationPaths } from "./job-application.openapi.js";
import { corporateEditorialPaths } from "./corporate-editorial.openapi.js";
import { blogPostPaths } from "./blog-post.openapi.js";
import { blogAuthorPaths } from "./blog-author.openapi.js";
import { blogCategoryPaths } from "./blog-category.openapi.js";
import { blogTagPaths } from "./blog-tag.openapi.js";
import { blogPublicationPaths } from "./blog-publication.openapi.js";
import { blogRelationshipsPaths } from "./blog-relationships.openapi.js";
import { servicePaths } from "./service.openapi.js";
import { projectPaths } from "./project.openapi.js";
import { caseStudyPaths } from "./case-study.openapi.js";
import { teamMemberPaths } from "./team-member.openapi.js";
import { faqPaths } from "./faq.openapi.js";
import { testimonialPaths } from "./testimonial.openapi.js";
import { clientPaths } from "./client.openapi.js";
import { revisionPaths } from "./revision.openapi.js";
import { publicPagePaths } from "./public-page.openapi.js";
import { publicPageSitemapPaths } from "./public-page-sitemap.openapi.js";
import { publicSearchPaths } from "./public-search.openapi.js";
import { publicBlogPaths } from "./public-blog.openapi.js";
import { jobOpeningPaths } from "./job-opening.openapi.js";
import { navigationPaths } from "./navigation.openapi.js";
import { contactManagementPaths } from "./contact-management.openapi.js";
import { publicContactPaths } from "./public-contact.openapi.js";
import { blockPaths } from "./block.openapi.js";
import { openApiSchemas } from "./openapi.schemas.js";
import { authPaths } from "./auth.openapi.js";
import { systemSettingPaths } from "./system-setting.openapi.js";
import { mediaPaths } from "./media.openapi.js";
import { pagePaths } from "./page.openapi.js";

const requestIdHeader = {
  $ref: "#/components/headers/RequestId",
};

const cacheControlHeader = {
  $ref: "#/components/headers/CacheControl",
};

function healthResponse(schemaName: string) {
  return {
    description: "The API process is running",
    headers: {
      "X-Request-Id": requestIdHeader,
      "Cache-Control": cacheControlHeader,
    },
    content: {
      "application/json": {
        schema: {
          $ref: `#/components/schemas/${schemaName}`,
        },
      },
    },
  };
}

export const openApiDocument = {
  openapi: "3.1.0",

  info: {
    title: "Corporate Web API",
    version: "0.1.0",
    description: "REST API for the corporate website and headless CMS.",
  },

  servers: [
    {
      url: "/",
      description: "Current API origin",
    },
  ],
  tags: [
    { name: "Monitoring", description: "Administrator-only operational snapshots" },
    {
      name: "Analytics",
      description: "Optional telemetry and administrator-only aggregated reports",
    },
    { name: "Audit Logs", description: "Administrator-only administrative mutation evidence" },
    { name: "Public Site", description: "Published localized website configuration and branding" },
    { name: "Site Configuration", description: "Managed administrator-only website configuration" },
    { name: "Navigation", description: "Administrator-only menu management" },
    { name: "Job Applications", description: "Private job submissions and authorized CV access" },
    {
      name: "Job Openings",
      description: "Administrator job management and public career discovery",
    },
    { name: "Contact Management", description: "Administrator-only contact inquiry management" },
    { name: "Public Contact", description: "Private contact inquiry submission" },
    { name: "Public Blog", description: "Published localized blog content and media" },
    { name: "Search", description: "Public localized content discovery" },
    { name: "Blog Posts", description: "Administrator-only draft blog posts" },
    { name: "Blog Authors", description: "Administrator-only editorial author profiles" },
    { name: "Blog Categories", description: "Administrator-only editorial categories" },
    { name: "Blog Tags", description: "Administrator-only editorial tags" },
    { name: "FAQs", description: "Administrator-only editorial faqs operations" },
    { name: "Testimonials", description: "Administrator-only editorial testimonials operations" },
    { name: "Clients", description: "Administrator-only editorial clients operations" },
    { name: "Team Members", description: "Administrator-only editorial team member operations" },
    { name: "Projects", description: "Administrator-only editorial project operations" },
    { name: "Case Studies", description: "Administrator-only editorial case study operations" },
    { name: "Pages", description: "Administrator-only CMS page operations" },
    { name: "Services", description: "Administrator-only editorial service operations" },
    { name: "Media", description: "Administrator-only media operations" },
    { name: "System Settings", description: "Administrator-only system settings" },
    { name: "Authentication", description: "CMS authentication endpoints" },
    {
      name: "Health",
      description: "API process health endpoints",
    },
  ],

  paths: {
    ...auditLogPaths,
    ...analyticsPaths,
    ...analyticsReportPaths,
    ...monitoringPaths,
    ...authPaths,
    ...systemSettingPaths,
    ...mediaPaths,
    ...pagePaths,
    ...servicePaths,
    ...blogPostPaths,
    ...blogAuthorPaths,
    ...blogCategoryPaths,
    ...blogTagPaths,
    ...blogRelationshipsPaths,
    ...blogPublicationPaths,
    ...corporateEditorialPaths,
    ...projectPaths,
    ...caseStudyPaths,
    ...teamMemberPaths,
    ...faqPaths,
    ...testimonialPaths,
    ...clientPaths,
    ...revisionPaths,
    ...blockPaths,
    ...publicPagePaths,
    ...publicPageSitemapPaths,
    ...publicSearchPaths,
    ...publicBlogPaths,
    ...publicContactPaths,
    ...contactManagementPaths,
    ...jobOpeningPaths,
    ...navigationPaths,
    ...siteConfigurationPaths,
    ...publicSitePaths,
    ...jobApplicationPaths,
    "/api/v1/health": {
      get: {
        tags: ["Health"],
        operationId: "getHealth",
        summary: "Get API health information",
        security: [],
        responses: {
          "200": healthResponse("HealthResponse"),
          "500": {
            $ref: "#/components/responses/InternalServerError",
          },
        },
      },
    },

    "/api/v1/health/ready": {
      get: {
        tags: ["Health"],
        operationId: "getReadiness",
        summary: "Check API dependency readiness",
        security: [],
        responses: {
          "200": {
            ...healthResponse("ReadinessResponse"),
            description: "Required dependencies are ready",
          },
          "503": {
            description: "Required dependency unavailable",
            headers: {
              "X-Request-Id": requestIdHeader,
              "Cache-Control": cacheControlHeader,
            },
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
        },
      },
    },

    "/api/v1/health/live": {
      get: {
        tags: ["Health"],
        operationId: "getLiveness",
        summary: "Check API process liveness",
        security: [],
        responses: {
          "200": healthResponse("LivenessResponse"),
          "500": {
            $ref: "#/components/responses/InternalServerError",
          },
        },
      },
    },
  },

  components: {
    securitySchemes: {
      BearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      RefreshCookie: { type: "apiKey", in: "cookie", name: "corporate_web_refresh" },
    },
    schemas: openApiSchemas,

    headers: {
      RequestId: {
        description: "Request correlation identifier",
        schema: {
          type: "string",
          format: "uuid",
        },
      },

      CacheControl: {
        description: "Health responses are not cached",
        schema: {
          type: "string",
          example: "no-store",
        },
      },
    },

    responses: {
      InternalServerError: {
        description: "Unexpected server error",
        headers: {
          "X-Request-Id": requestIdHeader,
        },
        content: {
          "application/json": {
            schema: {
              $ref: "#/components/schemas/ErrorResponse",
            },
          },
        },
      },

      ValidationError: {
        description: "Request validation failed",
        headers: {
          "X-Request-Id": requestIdHeader,
        },
        content: {
          "application/json": {
            schema: {
              $ref: "#/components/schemas/ErrorResponse",
            },
          },
        },
      },
    },
  },
};
