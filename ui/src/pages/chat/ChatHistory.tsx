import type { ConversationSummary } from "../../api";

export interface ChatHistoryProps {
  conversations: ConversationSummary[];
  activeConversationId?: string;
  isLoading: boolean;
  isError: boolean;
  disabled: boolean;
  onOpen: (conversationId: string) => void;
  onNewChat: () => void;
}

export function ChatHistory({
  conversations,
  activeConversationId,
  isLoading,
  isError,
  disabled,
  onOpen,
  onNewChat,
}: ChatHistoryProps) {
  return (
    <aside aria-label="Conversation history">
      <h2>History</h2>
      <button type="button" disabled={disabled} onClick={onNewChat}>
        New chat
      </button>

      {isLoading ? (
        <p role="status">Loading conversation history...</p>
      ) : isError ? (
        <p role="alert">Unable to load your conversation history.</p>
      ) : conversations.length === 0 ? (
        <p role="status">No saved conversations yet.</p>
      ) : (
        <ul>
          {conversations.map((conversation) => (
            <li key={conversation.conversation_id}>
              <button
                type="button"
                aria-label={`Open conversation ${conversation.conversation_id}`}
                aria-pressed={
                  conversation.conversation_id === activeConversationId
                }
                disabled={disabled}
                onClick={() => onOpen(conversation.conversation_id)}
              >
                <span>
                  {conversation.policy_number ?? "Saved conversation"}
                </span>
                <time dateTime={conversation.last_activity_at}>
                  {conversation.last_activity_at}
                </time>
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
