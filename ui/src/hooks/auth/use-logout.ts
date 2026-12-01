import { useMutation } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";

export function useLogout() {
  return useMutation({
    mutationFn: async () => {
      if (!supabase) {
        throw new Error("Supabase authentication is not configured.");
      }

      const { error } = await supabase.auth.signOut();
      if (error) {
        throw error;
      }
    },
  });
}
