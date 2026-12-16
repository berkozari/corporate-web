import {
  replaceSiteConfigurationSchema,
  siteConfigurationResponseSchema,
  type ReplaceSiteConfiguration,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
const endpoint = "/admin/site-configuration";
export async function getSiteConfiguration(signal: AbortSignal) {
  return (await authenticatedRequest(endpoint, siteConfigurationResponseSchema, { signal })).data;
}
export async function saveSiteConfiguration(input: ReplaceSiteConfiguration) {
  return (
    await authenticatedRequest(endpoint, siteConfigurationResponseSchema, {
      method: "PUT",
      data: replaceSiteConfigurationSchema.parse(input),
    })
  ).data;
}
