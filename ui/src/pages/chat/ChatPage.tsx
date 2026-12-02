import { useState } from "react";
import { Link } from "react-router-dom";
import { sendMessage, type ChatRequest } from "../../api";
import { useCurrentUser, usePolicies } from "../../hooks";
import { ApiError } from "../../lib/api-client";
import { useAuthStore } from "../../store";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type PolicySelection = {
  userId: string;
  policyId: string;
};

function getChatErrorMessage(error: unknown, isFirstTurn: boolean): string {
  let message: string;
  let mayHaveBeenPersisted = false;

  if (error instanceof ApiError) {
    if (error.kind === "unauthenticated" || error.status === 401) {
      return "Please sign in again to continue.";
    }

    if (error.status === 404) {
      return "The selected policy or conversation is unavailable.";
    }

    if (error.status === 503) {
      message = "The assistant is temporarily unavailable.";
      mayHaveBeenPersisted = true;
    } else if (error.kind === "configuration") {
      message = "The chat service is not configured.";
    } else if (error.kind === "session") {
      message = "Your sign-in session could not be verified.";
    } else if (
      error.kind === "network" ||
      error.kind === "invalid-response"
    ) {
      message = "Could not contact the assistant.";
      mayHaveBeenPersisted = true;
    } else if (
      error.kind === "http" &&
      error.status !== undefined &&
      error.status >= 500
    ) {
      message = "The assistant is temporarily unavailable.";
      mayHaveBeenPersisted = true;
    } else {
      message = "Could not contact the assistant.";
    }
  } else {
    message = "Could not contact the assistant.";
    mayHaveBeenPersisted = true;
  }

  if (mayHaveBeenPersisted) {
    const persistenceWarning = isFirstTurn
      ? "Your message may already have been saved; sending again could create a second conversation."
      : "Your message may already have been saved; sending again could duplicate it in this conversation.";
    return `${message} ${persistenceWarning} Check before sending again.`;
  }

  return message;
}

export function ChatPage() {
  const authUserId = useAuthStore((state) => state.user?.id);
  return <ChatPageContent key={authUserId ?? "signed-out"} />;
}

function ChatPageContent() {
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] =
    useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [policySelection, setPolicySelection] =
    useState<PolicySelection | null>(null);
  const authStatus = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const authUserId = useAuthStore((state) => state.user?.id);
  const applicationUser = useCurrentUser();
  const policyQuery = usePolicies();
  const policies = policyQuery.data ?? [];
  const requestedPolicyId =
    policySelection && policySelection.userId === authUserId
      ? policySelection.policyId
      : "";
  const selectedPolicyId =
    policies.length === 1
      ? policies[0].id
      : policies.some((policy) => policy.id === requestedPolicyId)
        ? requestedPolicyId
        : "";
  const selectedPolicy = policies.find(
    (policy) => policy.id === selectedPolicyId,
  );
  const canSendMessage =
    authStatus === "authenticated" &&
    applicationUser.isSuccess &&
    policyQuery.isSuccess &&
    Boolean(selectedPolicy) &&
    !loading;

  const applicationUserError =
    applicationUser.error instanceof ApiError &&
    (applicationUser.error.kind === "unauthenticated" ||
      (applicationUser.error.kind === "http" &&
        applicationUser.error.status === 401))
      ? "Please sign in again to verify your application account."
      : applicationUser.error instanceof ApiError &&
          applicationUser.error.kind === "http" &&
          applicationUser.error.status === 503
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

  const handleSend = async () => {
    const currentMessage = message.trim();

    if (
      !currentMessage ||
      !canSendMessage ||
      (!conversationId && !selectedPolicyId)
    ) {
      return;
    }

    const request: ChatRequest = conversationId
      ? { message: currentMessage, conversation_id: conversationId }
      : { message: currentMessage, policy_id: selectedPolicyId };

    setMessages((previous) => [
      ...previous,
      { role: "user", content: currentMessage },
    ]);
    setMessage("");
    setLoading(true);
    setError("");

    try {
      const response = await sendMessage(request);

      if (!conversationId && authUserId) {
        setPolicySelection({
          userId: authUserId,
          policyId: selectedPolicyId,
        });
      }
      setConversationId(response.conversation_id);

      setMessages((previous) => [
        ...previous,
        { role: "assistant", content: response.answer },
      ]);
    } catch (error) {
      setError(getChatErrorMessage(error, conversationId === null));
    } finally {
      setLoading(false);
    }
  };

  const startNewConversation = () => {
    setMessages([]);
    setConversationId(null);
    setMessage("");
    setError("");
  };

  return (
    <main>
      <header>
        <h1>Insurance AI</h1>
        <nav aria-label="Account">
          {authStatus === "checking" ? (
            <span>Checking sign-in...</span>
          ) : (
            <Link to="/login">
              {authStatus === "authenticated"
                ? (user?.email ?? "Account")
                : "Sign in"}
            </Link>
          )}
        </nav>
      </header>

      {authStatus === "authenticated" && (
        <section aria-label="Application account" aria-live="polite">
          {applicationUser.isPending ? (
            <p role="status">Verifying application account...</p>
          ) : applicationUser.isSuccess ? (
            <p role="status">
              Application account: {applicationUser.data.email}
            </p>
          ) : applicationUser.isError ? (
            <>
              <p role="alert">{applicationUserError}</p>
              <button
                type="button"
                disabled={applicationUser.isFetching}
                onClick={() => void applicationUser.refetch()}
              >
                {applicationUser.isFetching ? "Retrying..." : "Retry API check"}
              </button>
            </>
          ) : null}
        </section>
      )}

      {authStatus === "authenticated" && applicationUser.isSuccess && (
        <section aria-label="Policies" aria-live="polite">
          {policyQuery.isPending ? (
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
          ) : policyQuery.isSuccess && policies.length > 1 ? (
            <>
              <label htmlFor="policy-select">Policy</label>
              <select
                id="policy-select"
                value={selectedPolicyId}
                disabled={loading || Boolean(conversationId)}
                onChange={(event) => {
                  if (authUserId) {
                    setPolicySelection({
                      userId: authUserId,
                      policyId: event.target.value,
                    });
                  }
                }}
              >
                <option value="">Select a policy</option>
                {policies.map((policy) => (
                  <option key={policy.id} value={policy.id}>
                    {policy.policy_number} — {policy.policy_status} (
                    {policy.start_date} to {policy.end_date})
                  </option>
                ))}
              </select>
              {selectedPolicy ? (
                <p role="status">
                  Selected policy: {selectedPolicy.policy_number}
                </p>
              ) : (
                <p role="status">Select a policy before starting chat.</p>
              )}
            </>
          ) : null}
        </section>
      )}
      {authStatus !== "authenticated" && (
        <p role="status">Sign in to load your policies before chatting.</p>
      )}

      <button onClick={startNewConversation} disabled={loading}>
        New conversation
      </button>

      <section aria-live="polite">
        {messages.map((item, index) => (
          <div key={index}>
            <strong>
              {item.role === "user" ? "You" : "Assistant"}
            </strong>
            <p>{item.content}</p>
          </div>
        ))}

        {loading && <p>Thinking...</p>}
      </section>

      {error && <p role="alert">{error}</p>}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSend();
        }}
      >
        <input
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Ask about your insurance..."
          disabled={!canSendMessage}
        />

        <button type="submit" disabled={!canSendMessage || !message.trim()}>
          Send
        </button>
      </form>
    </main>
  );
}
