import { apiRequest } from "../lib/api-client";

export interface ApiPolicy {
  id: string;
  policy_number: string;
  policy_status: string;
  start_date: string;
  end_date: string;
}

/** Returns the policies owned by the user resolved from the bearer token. */
export function getPolicies(signal?: AbortSignal): Promise<ApiPolicy[]> {
  return apiRequest<ApiPolicy[]>("/api/policies", {
    method: "GET",
    signal,
  });
}
