import { useState } from "react";
import { Link } from "react-router-dom";
import { sendMessage } from "../../api";
import { useCurrentUser } from "../../hooks";
import { ApiError } from "../../lib/api-client";
import { useAuthStore } from "../../store";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export function ChatPage() {
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] =
    useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const authStatus = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const applicationUser = useCurrentUser();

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

  const handleSend = async () => {
    const currentMessage = message.trim();

    if (!currentMessage || loading) {
      return;
    }

    setMessages((previous) => [
      ...previous,
      { role: "user", content: currentMessage },
    ]);
    setMessage("");
    setLoading(true);
    setError("");

    try {
      const response = await sendMessage(
        currentMessage,
        conversationId,
      );

      setConversationId(response.conversation_id);

      setMessages((previous) => [
        ...previous,
        { role: "assistant", content: response.answer },
      ]);
    } catch {
      setError("Could not contact the assistant.");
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

      {error && <p>{error}</p>}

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
          disabled={loading}
        />

        <button type="submit" disabled={loading || !message.trim()}>
          Send
        </button>
      </form>
    </main>
  );
}
