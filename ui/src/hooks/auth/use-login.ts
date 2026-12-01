import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";

export interface LoginCredentials {
  email: string;
  password: string;
}

export function useLogin() {
  const credentialsRef = useRef<LoginCredentials | null>(null);

  const mutation = useMutation<void, Error, void>({
    mutationFn: async () => {
      const credentials = credentialsRef.current;

      try {
        if (!credentials) {
          throw new Error("Login credentials were not provided.");
        }

        if (!supabase) {
          throw new Error("Supabase authentication is not configured.");
        }

        const { data, error } =
          await supabase.auth.signInWithPassword(credentials);
        if (error) {
          throw error;
        }

        if (!data.session) {
          throw new Error("Supabase did not return a session.");
        }
      } finally {
        credentialsRef.current = null;
      }
    },
  });

  const authenticate = (credentials: LoginCredentials): void => {
    if (credentialsRef.current) {
      return;
    }

    credentialsRef.current = {
      ...credentials,
      email: credentials.email.trim(),
    };
    mutation.mutate(undefined);
  };

  return { ...mutation, authenticate };
}
