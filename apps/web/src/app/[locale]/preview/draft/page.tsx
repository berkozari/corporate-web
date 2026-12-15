import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSiteLocale } from "@corporate-web/contracts";
import { PreviewPanel } from "./PreviewPanel";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { absolute: "Draft preview" },
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};
export default async function DraftPreviewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSiteLocale(locale)) notFound();
  return <PreviewPanel locale={locale} />;
}
