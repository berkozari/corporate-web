import { useQuery } from "@tanstack/react-query";

import { queryKeys } from "@/lib/query-keys";
import { getApiHealth } from "@/services/api/health.api";

export function useApiHealth() {
  return useQuery({
    queryKey: queryKeys.public.health,
    queryFn: ({ signal }) => getApiHealth(signal),
    staleTime: 15_000,
    refetchInterval: false,
  });
}
