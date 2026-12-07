import { useMutation } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";
import { clearChatServerState } from "../../lib/chat-account-boundary";
import { useAuthStore, useChatDraftStore } from "../../store";

export function useLogout() {
  return useMutation({
    mutationFn: async () => {
      const userId = useAuthStore.getState().user?.id;
      if (!supabase) {
        throw new Error("Supabase authentication is not configured.");
      }

      const { error } = await supabase.auth.signOut();
      if (error) {
        throw error;
      }

      if (userId) {
        useChatDraftStore.getState().clearAccountDrafts(userId);
      }
      clearChatServerState();
    },
  });
}
