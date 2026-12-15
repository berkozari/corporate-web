import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMedia, getPreview, mediaKeys } from "@/features/media/services/media.api";
export function CoverPreview({ scope, id }: { scope: string; id: string }) {
  const detail = useQuery({
    queryKey: mediaKeys.detail(scope, id),
    queryFn: ({ signal }) => getMedia(id, signal),
    retry: false,
  });
  const preview = useQuery({
    queryKey: mediaKeys.preview(scope, id, "THUMBNAIL"),
    queryFn: ({ signal }) => getPreview(id, "THUMBNAIL", signal),
    enabled:
      detail.data?.data.status === "READY" &&
      detail.data.data.variants.some((variant) => variant.kind === "THUMBNAIL"),
    staleTime: 45_000,
    gcTime: 0,
    retry: false,
  });
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div className="space-y-1">
      {preview.data && broken !== preview.data.url && (
        <img
          className="h-28 w-44 rounded border object-contain"
          src={preview.data.url}
          alt={detail.data?.data.altText || "Selected image"}
          referrerPolicy="no-referrer"
          onError={() => setBroken(preview.data?.url ?? null)}
        />
      )}
      <p className="text-sm break-all">{detail.data?.data.originalFilename ?? id}</p>
      {detail.isError && <p role="alert">Image unavailable.</p>}
    </div>
  );
}
