import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { siteLocaleSchema } from "@corporate-web/contracts";
import { DiscoveryLanguages } from "@/features/blog/components/PublicBlogComponents";
import { SubmissionForm } from "@/features/contact-career/components/SubmissionForm";
import { submissionConfig } from "@/features/contact-career/services/submission-config";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "tr" ? "İletişim" : "Contact",
    robots: { index: false, follow: true },
  };
}
export default async function Contact({ params }: { params: Promise<{ locale: string }> }) {
  const lang = siteLocaleSchema.safeParse((await params).locale);
  if (!lang.success) notFound();
  const locale = lang.data;
  const tr = locale === "tr";
  const config = submissionConfig("contact", locale);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      <DiscoveryLanguages locale={locale} en="/en/contact/form" tr="/tr/contact/form" />
      <h1 className="text-4xl font-bold">{tr ? "İletişim" : "Contact us"}</h1>
      {config ? (
        <SubmissionForm locale={locale} config={config} />
      ) : (
        <p role="status">
          {tr
            ? "İletişim formu şu anda kullanılamıyor."
            : "The contact form is currently unavailable."}
        </p>
      )}
    </main>
  );
}
