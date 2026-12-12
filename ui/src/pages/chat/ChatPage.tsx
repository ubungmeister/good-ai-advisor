import {
  Link,
  Navigate,
  useNavigate,
  useParams,
} from "react-router-dom";

import { type ChatRequest } from "../../api";
import {
  ChatForm,
  type ChatFormSubmission,
  type ChatFormSubmissionOutcome,
} from "../../forms";
import {
  useConversation,
  useConversations,
  useCurrentUser,
  usePolicies,
  useSendChatMessage,
} from "../../hooks";
import { ApiError } from "../../lib/api-client";
import { useAuthStore, useChatDraftStore } from "../../store";
import { ChatHistory } from "./ChatHistory";
import { ChatTranscript } from "./ChatTranscript";

export function ChatRootRedirect() {
  const authStatus = useAuthStore((state) => state.status);
  const supabaseUserId = useAuthStore((state) => state.user?.id);
  const currentUser = useCurrentUser();
  const conversations = useConversations();
  const newChatDraft = supabaseUserId
    ? useChatDraftStore.getState().getDraft(supabaseUserId, "new")
    : undefined;

  if (authStatus === "checking") {
    return <p role="status">Checking sign-in...</p>;
  }

  if (
    authStatus === "authenticated" &&
    supabaseUserId &&
    newChatDraft
  ) {
    return <Navigate to="/chat/new" replace />;
  }

  if (authStatus === "authenticated" && currentUser.isPending) {
    return <p role="status">Verifying application account...</p>;
  }

  if (
    authStatus === "authenticated" &&
    currentUser.isSuccess &&
    conversations.isPending
  ) {
    return <p role="status">Loading conversation history...</p>;
  }

  if (
    authStatus === "authenticated" &&
    currentUser.isSuccess &&
    conversations.isSuccess &&
    conversations.data[0]
  ) {
    return (
      <Navigate
        to={`/chat/${conversations.data[0].conversation_id}`}
        replace
      />
    );
  }

  return <Navigate to="/chat/new" replace />;
}

export function ChatPage() {
  const { conversationId } = useParams();
  const supabaseUserId = useAuthStore((state) => state.user?.id);
  const slot = conversationId ?? "new";

  return (
    <ChatPageContent
      key={JSON.stringify([supabaseUserId ?? null, slot])}
      conversationId={conversationId ?? null}
    />
  );
}

function ChatPageContent({
  conversationId,
}: {
  conversationId: string | null;
}) {
  const navigate = useNavigate();
  const authStatus = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const supabaseUserId = useAuthStore((state) => state.user?.id);
  const currentUser = useCurrentUser();
  const policyQuery = usePolicies();
  const conversations = useConversations();
  const conversationQuery = useConversation(conversationId ?? "");
  const chatSend = useSendChatMessage();
  const accountLabel =
    authStatus === "authenticated" ? (user?.email ?? "Account") : "Sign in";

  const policies = policyQuery.data ?? [];
  const conversation = conversationId ? conversationQuery.data : undefined;
  const isSavedConversation = conversationId !== null;
  const boundPolicyNumber =
    conversation?.policy_number ??
    policies.find((policy) => policy.id === conversation?.policy_id)
      ?.policy_number;

  const canSendMessage =
    authStatus === "authenticated" &&
    currentUser.isSuccess &&
    (isSavedConversation
      ? conversationQuery.isSuccess
      : policyQuery.isSuccess) &&
    !chatSend.isPending;

  const applicationUserError =
    currentUser.error instanceof ApiError &&
    (currentUser.error.kind === "unauthenticated" ||
      (currentUser.error.kind === "http" &&
        currentUser.error.status === 401))
      ? "Please sign in again to verify your application account."
      : currentUser.error instanceof ApiError &&
          currentUser.error.kind === "http" &&
          currentUser.error.status === 503
        ? "The application account service is temporarily unavailable."
        : "Unable to verify your application account.";

  const policyError =
    policyQuery.error instanceof ApiError &&
    policyQuery.error.kind === "http" &&
    policyQuery.error.status === 401
      ? "Please sign in again to load your policies."
      : policyQuery.error instanceof ApiError &&
          policyQuery.error.kind === "http" &&
          policyQuery.error.status === 503
        ? "Your policies are temporarily unavailable."
        : "Unable to load your policies.";

  const handleSend = async (
    submission: ChatFormSubmission,
  ): Promise<ChatFormSubmissionOutcome> => {
    if (
      authStatus !== "authenticated" ||
      !supabaseUserId ||
      !currentUser.isSuccess
    ) {
      return "stale";
    }

    let request: ChatRequest;
    if (conversationId) {
      if (!conversationQuery.isSuccess) {
        return "stale";
      }
      request = {
        message: submission.message,
        conversation_id: conversationId,
      };
    } else {
      if (!policyQuery.isSuccess || !submission.policyId) {
        return "stale";
      }
      request = {
        message: submission.message,
        policy_id: submission.policyId,
      };
    }

    const result = await chatSend.send(request);
    if (result.kind === "sent" && !conversationId) {
      navigate(`/chat/${result.response.conversation_id}`);
    }
    return result.kind;
  };

  const conversationLoadError =
    conversationQuery.error instanceof ApiError &&
    (conversationQuery.error.status === 404 ||
      conversationQuery.error.status === 422)
      ? "This conversation is unavailable."
      : "Unable to load this conversation.";

  return (
    <main>
      <header>
        <h1>Insurance AI</h1>
        <nav aria-label="Account">
          {authStatus === "checking" ? (
            <span>Checking sign-in...</span>
          ) : chatSend.isPending ? (
            <span aria-disabled="true">{accountLabel}</span>
          ) : (
            <Link to="/login">{accountLabel}</Link>
          )}
        </nav>
      </header>

      {authStatus === "authenticated" && (
        <section aria-label="Application account" aria-live="polite">
          {currentUser.isPending ? (
            <p role="status">Verifying application account...</p>
          ) : currentUser.isSuccess ? (
            <p role="status">
              Application account: {currentUser.data.email}
            </p>
          ) : currentUser.isError ? (
            <>
              <p role="alert">{applicationUserError}</p>
              <button
                type="button"
                disabled={currentUser.isFetching}
                onClick={() => void currentUser.refetch()}
              >
                {currentUser.isFetching ? "Retrying..." : "Retry API check"}
              </button>
            </>
          ) : null}
        </section>
      )}

      {authStatus === "authenticated" && currentUser.isSuccess && (
        <section aria-label="Policies" aria-live="polite">
          {isSavedConversation ? (
            boundPolicyNumber ? (
              <p role="status">Selected policy: {boundPolicyNumber}</p>
            ) : null
          ) : policyQuery.isPending ? (
            <p role="status">Loading your policies...</p>
          ) : policyQuery.isError ? (
            <>
              <p role="alert">{policyError}</p>
              <button
                type="button"
                disabled={policyQuery.isFetching}
                onClick={() => void policyQuery.refetch()}
              >
                {policyQuery.isFetching ? "Retrying..." : "Retry policies"}
              </button>
            </>
          ) : policyQuery.isSuccess && policies.length === 0 ? (
            <p role="status">
              No policies are available for this account. Chat is unavailable.
            </p>
          ) : policyQuery.isSuccess && policies.length === 1 ? (
            <p role="status">
              Selected policy: {policies[0].policy_number}
            </p>
          ) : null}
        </section>
      )}

      {authStatus !== "authenticated" && (
        <p role="status">Sign in to load your policies before chatting.</p>
      )}

      {isSavedConversation && conversationQuery.isPending && (
        <p role="status">Loading conversation...</p>
      )}
      {isSavedConversation && conversationQuery.isError && (
        <p role="alert">{conversationLoadError}</p>
      )}
      {isSavedConversation && conversationQuery.isSuccess && (
        <ChatTranscript messages={conversationQuery.data.messages} />
      )}
      {!isSavedConversation && (
        <p role="status">Start a new chat about your insurance.</p>
      )}

      {chatSend.isPending && <p role="status">Thinking...</p>}
      {chatSend.errorMessage && <p role="alert">{chatSend.errorMessage}</p>}

      {authStatus === "authenticated" && currentUser.isSuccess && (
        <ChatHistory
          conversations={conversations.data ?? []}
          activeConversationId={conversationId ?? undefined}
          isLoading={conversations.isPending}
          isError={conversations.isError}
          disabled={chatSend.isPending}
          onNewChat={() => navigate("/chat/new")}
          onOpen={(id) => navigate(`/chat/${id}`)}
        />
      )}

      {!isSavedConversation ||
      (conversationQuery.data !== undefined &&
        authStatus === "authenticated") ? (
        <ChatForm
          userId={supabaseUserId ?? null}
          slot={conversationId ?? "new"}
          policies={policies}
          policiesReady={policyQuery.isSuccess}
          disabled={!canSendMessage}
          onSubmit={handleSend}
        />
      ) : null}
    </main>
  );
}
