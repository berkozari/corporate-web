import { useRef, useState } from "react";
import { ChevronDown, LogOut, UserCircle } from "lucide-react";
import { DropdownMenu } from "radix-ui";

import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { sessionService } from "@/features/auth/services/session.service";

export function AdminUserMenu() {
  const user = useAuthStore((state) => state.session?.user);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function logout() {
    if (lock.current) return;

    lock.current = true;
    setBusy(true);
    setFailed(false);

    try {
      await sessionService.signOut();
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!user) return null;

  return (
    <div className="relative min-w-0">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            type="button"
            variant="ghost"
            aria-label="Account menu"
            disabled={busy}
            className="h-auto gap-2 px-2 py-1.5"
          >
            <UserCircle className="size-7 text-muted-foreground" aria-hidden="true" />

            <span className="hidden min-w-0 text-left sm:block">
              <span className="block max-w-36 truncate text-sm font-medium">
                {user.displayName}
              </span>
              <span className="block text-xs text-muted-foreground">{user.role}</span>
            </span>

            <ChevronDown className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={8}
            className="z-50 w-64 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
          >
            <DropdownMenu.Label className="space-y-1 px-3 py-2">
              <p className="truncate text-sm font-medium">{user.displayName}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              <p className="text-xs text-muted-foreground">{user.role}</p>
            </DropdownMenu.Label>

            <DropdownMenu.Separator className="my-1 h-px bg-border" />

            <DropdownMenu.Item
              disabled={busy}
              onSelect={() => void logout()}
              className="flex cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-sm text-destructive outline-none focus:bg-accent data-disabled:opacity-50"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Sign out
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      {failed && (
        <p
          role="alert"
          className="absolute top-full right-0 z-40 mt-2 w-64 rounded-md border bg-background p-3 text-sm text-destructive shadow-md"
        >
          Sign-out could not be confirmed. Please try again.
        </p>
      )}
    </div>
  );
}
