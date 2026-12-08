import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { MediaAssetData } from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { authStore } from "@/stores/auth.store";
import { deleteMedia, mediaKeys } from "../services/media.api";
export function DeleteMediaAction({
  asset,
  scope,
  close,
}: {
  asset: MediaAssetData;
  scope: string;
  close: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const client = useQueryClient();
  const active = () =>
    authStore.getState().session?.scopeId === scope &&
    authStore.getState().session?.user.role === "ADMIN";
  async function remove() {
    if (lock.current || !active()) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await deleteMedia(asset.id);
      if (active()) {
        close();
        client.removeQueries({ queryKey: mediaKeys.detail(scope, asset.id) });
        await client.invalidateQueries({ queryKey: mediaKeys.root(scope) });
      }
    } catch {
      if (active()) {
        setError(
          "Deletion could not be confirmed. The image may be referenced or unavailable. Refresh before retrying.",
        );
        await client.invalidateQueries({ queryKey: mediaKeys.root(scope) });
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (
    !["READY", "FAILED"].includes(asset.status) ||
    !asset.mimeType ||
    asset.sizeBytes === null ||
    !asset.checksumSha256
  )
    return null;
  return (
    <section className="space-y-2 border-t pt-3" aria-label="Delete media">
      {!confirming ? (
        <Button variant="destructive" onClick={() => setConfirming(true)}>
          Delete media
        </Button>
      ) : (
        <>
          <p className="text-sm">
            Remove this image from the library? Physical cleanup will run in the background after
            the upload grace period. This cannot be undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
              Confirm deletion
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setConfirming(false)}>
              Cancel deletion
            </Button>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
