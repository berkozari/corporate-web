export const queryKeys = {
  public: {
    root: ["public"] as const,
    health: ["public", "api-health"] as const,
  },
  session: {
    root: ["session"] as const,
    scope: (scopeId: string) => ["session", scopeId] as const,
  },
} as const;
