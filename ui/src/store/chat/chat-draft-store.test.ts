import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { useChatDraftStore } from "./chat-draft-store";

const savedConversationId = "9a7f2542-b0ae-4a80-8517-308ad21532f1";

describe("chat draft store", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    useChatDraftStore.setState({
      drafts: {},
      storageAvailable: true,
    });
  });

  afterEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("persists a draft in this tab and restores it after the store reloads", async () => {
    const draft = {
      text: "  Where is my baggage covered?  ",
      policyId: "owned-policy-1",
    };

    expect(
      useChatDraftStore.getState().setDraft("user-a", "new", draft),
    ).toBe(true);

    const storageKey = window.sessionStorage.key(0);
    expect(storageKey).not.toBeNull();
    const serializedDrafts = window.sessionStorage.getItem(storageKey!);
    expect(serializedDrafts).toContain("user-a");
    expect(serializedDrafts).toContain("owned-policy-1");
    expect(serializedDrafts).not.toContain("access_token");
    expect(serializedDrafts).not.toContain("assistant");

    vi.resetModules();
    const { useChatDraftStore: reloadedStore } = await import(
      "./chat-draft-store"
    );

    expect(reloadedStore.getState().getDraft("user-a", "new")).toEqual(draft);
  });

  it("isolates drafts by account and conversation slot", () => {
    const newChatDraft = { text: "New chat", policyId: "policy-a" };
    const savedChatDraft = { text: "Saved chat follow-up" };
    const otherAccountDraft = { text: "Other account" };
    const store = useChatDraftStore.getState();

    store.setDraft("user-a", "new", newChatDraft);
    store.setDraft("user-a", savedConversationId, savedChatDraft);
    store.setDraft("user-b", "new", otherAccountDraft);

    expect(store.getDraft("user-a", "new")).toEqual(newChatDraft);
    expect(store.getDraft("user-a", savedConversationId)).toEqual(
      savedChatDraft,
    );
    expect(store.getDraft("user-b", "new")).toEqual(otherAccountDraft);
    expect(store.getDraft("user-b", savedConversationId)).toBeUndefined();
  });

  it("clears one slot or one account without touching other drafts", () => {
    const store = useChatDraftStore.getState();
    store.setDraft("user-a", "new", { text: "New chat", policyId: "policy-a" });
    store.setDraft("user-a", savedConversationId, { text: "Saved chat" });
    store.setDraft("user-b", "new", { text: "Other account" });

    store.clearDraft("user-a", "new");

    expect(store.getDraft("user-a", "new")).toBeUndefined();
    expect(store.getDraft("user-a", savedConversationId)).toEqual({
      text: "Saved chat",
    });
    expect(store.getDraft("user-b", "new")).toEqual({
      text: "Other account",
    });

    store.clearAccountDrafts("user-a");

    expect(store.getDraft("user-a", savedConversationId)).toBeUndefined();
    expect(store.getDraft("user-b", "new")).toEqual({
      text: "Other account",
    });
  });

  it("keeps typed drafts in memory when session storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is blocked.", "SecurityError");
    });
    const store = useChatDraftStore.getState();

    expect(
      store.setDraft("user-a", "new", { text: "Keep typing", policyId: "p1" }),
    ).toBe(false);
    expect(useChatDraftStore.getState().storageAvailable).toBe(false);
    expect(useChatDraftStore.getState().getDraft("user-a", "new")).toEqual({
      text: "Keep typing",
      policyId: "p1",
    });
  });
});
