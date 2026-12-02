import { apiRequest } from "../lib/api-client";

export interface ApiPerson {
  first_name: string | null;
  last_name: string | null;
  date_of_birth: string | null;
  phone: string | null;
}

export interface ApiUser {
  id: string;
  email: string;
  status: string;
  person: ApiPerson;
}

/**
 * Reads the application user resolved by FastAPI from the verified Supabase
 * token subject. This confirms backend identity without passing a user ID.
 */
export function getCurrentUser(signal?: AbortSignal): Promise<ApiUser> {
  return apiRequest<ApiUser>("/api/users/me", { signal });
}
