import type { User } from "@supabase/supabase-js";
import { create } from "zustand";
import { supabase } from "../../lib/supabase";
import { clearChatServerState } from "../../lib/chat-account-boundary";
import { useChatDraftStore } from "../chat";

export type AuthStatus = "checking" | "authenticated" | "unauthenticated";

interface AuthState {
  status: AuthStatus;
  user: User | null;
}

export const useAuthStore = create<AuthState>(() => ({
  status: supabase ? "checking" : "unauthenticated",
  user: null,
}));

let lastKnownUserId: string | undefined;

if (supabase) {
  supabase.auth.onAuthStateChange((_event, session) => {
    const previousUserId =
      useAuthStore.getState().user?.id ?? lastKnownUserId;
    const nextUserId = session?.user.id;

    if (
      previousUserId &&
      nextUserId &&
      previousUserId !== nextUserId
    ) {
      useChatDraftStore.getState().clearAccountDrafts(previousUserId);
      clearChatServerState();
    }

    if (nextUserId) {
      lastKnownUserId = nextUserId;
    }

    useAuthStore.setState({
      status: session ? "authenticated" : "unauthenticated",
      user: session?.user ?? null,
    });
  });
}
