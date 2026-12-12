import type { ConversationMessage } from "../../api";

interface ChatTranscriptProps {
  messages: ConversationMessage[];
}

function messageLabel(role: ConversationMessage["role"]): string {
  switch (role) {
    case "USER":
      return "You";
    case "ASSISTANT":
      return "Assistant";
    case "SYSTEM":
      return "System";
  }
}

export function ChatTranscript({ messages }: ChatTranscriptProps) {
  return (
    <section aria-label="Conversation transcript" aria-live="polite">
      {messages.length === 0 ? (
        <p role="status">No messages in this conversation yet.</p>
      ) : (
        messages.map((message) => (
          <article key={message.id}>
            <strong>{messageLabel(message.role)}</strong>
            <p>{message.content}</p>
          </article>
        ))
      )}
    </section>
  );
}
