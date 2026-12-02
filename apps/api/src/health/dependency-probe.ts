export type DependencyCheck = () => Promise<boolean>;

export function createDependencyProbe(check: DependencyCheck, timeoutMs = 2000): DependencyCheck {
  let active: Promise<boolean> | undefined;

  return async () => {
    const pending =
      active ??
      (active = Promise.resolve()
        .then(check)
        .catch(() => false)
        .finally(() => {
          active = undefined;
        }));

    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      return await Promise.race([
        pending,

        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), timeoutMs);
        }),
      ]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  };
}
