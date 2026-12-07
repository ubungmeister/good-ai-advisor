import { queryClient } from "./query-client";

let chatAccountGeneration = 0;

export function getChatAccountGeneration(): number {
  return chatAccountGeneration;
}

export function clearChatServerState(): void {
  // The generation invalidates late callbacks; clear() cancels and drops the
  // query and mutation caches.
  chatAccountGeneration += 1;
  queryClient.clear();
}
