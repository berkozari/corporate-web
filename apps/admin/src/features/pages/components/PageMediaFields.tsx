import { useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import type { PageMediaData } from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { MediaPicker } from "@/features/media/components/MediaPicker";
import { getMedia, getPreview, mediaKeys } from "@/features/media/services/media.api";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { authStore } from "@/stores/auth.store";
type Slot = keyof PageMediaData;
type Props = { value: PageMediaData; onChange: (value: PageMediaData) => void; disabled?: boolean };
function Preview({ id, scope }: { id: string; scope: string }) {
  const detail = useQuery({
    queryKey: mediaKeys.detail(scope, id),
    queryFn: ({ signal }) => getMedia(id, signal),
    retry: false,
  });
  const preview = useQuery({
    queryKey: mediaKeys.preview(scope, id, "THUMBNAIL"),
    queryFn: ({ signal }) => getPreview(id, "THUMBNAIL", signal),
    enabled: detail.data?.data.status === "READY",
    staleTime: 45_000,
    gcTime: 0,
    retry: false,
  });
  return (
    <div className="space-y-1">
      {preview.data && (
        <img
          className="h-24 w-40 rounded border object-contain"
          src={preview.data.url}
          alt={detail.data?.data.altText || "Selected image"}
          referrerPolicy="no-referrer"
        />
      )}
      <p className="text-sm break-all">{detail.data?.data.originalFilename ?? id}</p>
      {detail.isError && <p role="alert">Image unavailable.</p>}
    </div>
  );
}
function Fields({ value, onChange, disabled, scope }: Props & { scope: string }) {
  const [slot, setSlot] = useState<Slot | null>(null);
  function change(key: Slot, id: string | null) {
    const session = authStore.getState().session;
    if (!disabled && session?.scopeId === scope && session.user.role === "ADMIN")
      onChange({ ...value, [key]: id });
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {(
        [
          ["coverMediaId", "Cover image"],
          ["ogMediaId", "Open Graph image"],
        ] as const
      ).map(([key, label]) => (
        <section key={key} className="space-y-2 rounded border p-3">
          <h3 className="font-medium">{label}</h3>
          {value[key] ? (
            <Preview key={value[key]} id={value[key]} scope={scope} />
          ) : (
            <p className="text-sm text-muted-foreground">No image selected.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => setSlot(key)}
            >
              {value[key] ? "Change image" : "Select image"}
            </Button>
            {value[key] && (
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => change(key, null)}
              >
                Remove
              </Button>
            )}
          </div>
        </section>
      ))}
      {slot &&
        !disabled &&
        createPortal(
          <MediaPicker
            multiple={false}
            onSelect={(ids) => {
              if (ids[0]) change(slot, ids[0]);
            }}
            onClose={() => setSlot(null)}
          />,
          document.body,
        )}
    </div>
  );
}
export function PageMediaFields(props: Props) {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? <Fields key={scope} {...props} scope={scope} /> : null;
}
