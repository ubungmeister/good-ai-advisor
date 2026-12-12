import { create } from "zustand";

export type ChatDraftSlot = "new" | (string & {});

export interface ChatDraft {
  text: string;
  policyId?: string;
}

type AccountDrafts = Record<string, ChatDraft>;
type DraftMap = Record<string, AccountDrafts>;

interface ChatDraftState {
  drafts: DraftMap;
  storageAvailable: boolean;
  getDraft: (userId: string, slot: ChatDraftSlot) => ChatDraft | undefined;
  setDraft: (
    userId: string,
    slot: ChatDraftSlot,
    draft: ChatDraft,
  ) => boolean;
  clearDraft: (userId: string, slot: ChatDraftSlot) => void;
  clearAccountDrafts: (userId: string) => void;
}

const storageKey = "good-ai-advisor:chat-drafts:v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeDraft(value: unknown): ChatDraft | undefined {
  if (!isRecord(value) || typeof value.text !== "string") {
    return undefined;
  }

  return {
    text: value.text,
    ...(typeof value.policyId === "string"
      ? { policyId: value.policyId }
      : {}),
  };
}

function normalizeDraftMap(value: unknown): DraftMap {
  if (!isRecord(value)) {
    return {};
  }

  const drafts: DraftMap = {};
  for (const [userId, accountValue] of Object.entries(value)) {
    if (!isRecord(accountValue)) {
      continue;
    }

    const accountDrafts: AccountDrafts = {};
    for (const [slot, draftValue] of Object.entries(accountValue)) {
      const draft = normalizeDraft(draftValue);
      if (draft) {
        accountDrafts[slot] = draft;
      }
    }

    if (Object.keys(accountDrafts).length > 0) {
      drafts[userId] = accountDrafts;
    }
  }

  return drafts;
}

function getSessionStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

function readDrafts(): { drafts: DraftMap; available: boolean } {
  const storage = getSessionStorage();
  if (!storage) {
    return { drafts: {}, available: false };
  }

  try {
    const serializedDrafts = storage.getItem(storageKey);
    if (serializedDrafts === null) {
      return { drafts: {}, available: true };
    }

    return {
      drafts: normalizeDraftMap(JSON.parse(serializedDrafts)),
      available: true,
    };
  } catch {
    return { drafts: {}, available: false };
  }
}

function persistDrafts(drafts: DraftMap): boolean {
  const storage = getSessionStorage();
  if (!storage) {
    return false;
  }

  try {
    storage.setItem(storageKey, JSON.stringify(drafts));
    return true;
  } catch {
    return false;
  }
}

const initialState = readDrafts();

export const useChatDraftStore = create<ChatDraftState>((set, get) => ({
  drafts: initialState.drafts,
  storageAvailable: initialState.available,

  getDraft: (userId, slot) => {
    const draft = get().drafts[userId]?.[slot];
    return draft ? { ...draft } : undefined;
  },

  setDraft: (userId, slot, draft) => {
    const storedDraft: ChatDraft = {
      text: draft.text,
      ...(typeof draft.policyId === "string"
        ? { policyId: draft.policyId }
        : {}),
    };
    const drafts = {
      ...get().drafts,
      [userId]: {
        ...get().drafts[userId],
        [slot]: storedDraft,
      },
    };
    const storageAvailable = persistDrafts(drafts);
    set({ drafts, storageAvailable });
    return storageAvailable;
  },

  clearDraft: (userId, slot) => {
    const drafts = { ...get().drafts };
    const accountDrafts = { ...drafts[userId] };
    delete accountDrafts[slot];

    if (Object.keys(accountDrafts).length > 0) {
      drafts[userId] = accountDrafts;
    } else {
      delete drafts[userId];
    }

    set({
      drafts,
      storageAvailable: persistDrafts(drafts),
    });
  },

  clearAccountDrafts: (userId) => {
    const drafts = { ...get().drafts };
    delete drafts[userId];

    set({
      drafts,
      storageAvailable: persistDrafts(drafts),
    });
  },
}));
