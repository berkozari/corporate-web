"use client";
import { useLocale } from "next-intl";
import { PublicPageFrame, PublicPageTitle } from "@/components/layout/public-content";
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const tr = useLocale() === "tr";
  return (
    <PublicPageFrame width="reading">
      <PublicPageTitle>{tr ? "Bir sorun oluştu" : "Something went wrong"}</PublicPageTitle>
      <p role="alert">
        {tr ? "İçerik şu anda yüklenemiyor." : "Content is currently unavailable."}
      </p>
      <div>
        <button type="button" onClick={reset} className="site-content-action">
          {tr ? "Tekrar dene" : "Try again"}
        </button>
      </div>
    </PublicPageFrame>
  );
}
