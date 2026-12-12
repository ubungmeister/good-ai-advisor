import { useLayoutEffect, useRef } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { useChatDraftStore, type ChatDraftSlot } from "../../store";
import { ChatForm } from "./ChatForm";

const userId = "supabase-user-a";
const savedConversationId = "9a7f2542-b0ae-4a80-8517-308ad21532f1";
const policyOne = {
  id: "owned-policy-1",
  policy_number: "TRAVEL-001",
  policy_status: "ACTIVE",
  start_date: "2026-01-01",
  end_date: "2026-12-31",
};
const policyTwo = {
  id: "owned-policy-2",
  policy_number: "TRAVEL-002",
  policy_status: "ACTIVE",
  start_date: "2026-01-01",
  end_date: "2026-12-31",
};

function resetDraftStore() {
  window.sessionStorage.clear();
  useChatDraftStore.setState({
    drafts: {},
    storageAvailable: true,
  });
}

describe("ChatForm", () => {
  beforeEach(resetDraftStore);

  afterEach(() => {
    cleanup();
    resetDraftStore();
    vi.restoreAllMocks();
  });

  it("restores the same account and slot draft after unmount and remount", () => {
    useChatDraftStore.getState().setDraft(userId, "new", {
      text: "My unsent question",
      policyId: policyOne.id,
    });
    const onSubmit = vi.fn();

    const firstRender = render(
      <ChatForm
        userId={userId}
        slot="new"
        policies={[policyOne, policyTwo]}
        policiesReady
        onSubmit={onSubmit}
      />,
    );

    expect(
      (screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement)
        .value,
    ).toBe("My unsent question");
    expect(
      (screen.getByRole("combobox", { name: "Policy" }) as HTMLSelectElement)
        .value,
    ).toBe(policyOne.id);
    firstRender.unmount();

    render(
      <ChatForm
        userId={userId}
        slot="new"
        policies={[policyOne, policyTwo]}
        policiesReady
        onSubmit={onSubmit}
      />,
    );

    expect(
      (screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement)
        .value,
    ).toBe("My unsent question");
    expect(
      (screen.getByRole("combobox", { name: "Policy" }) as HTMLSelectElement)
        .value,
    ).toBe(policyOne.id);
  });

  it("restores a saved new-chat policy after owned policies finish loading", async () => {
    useChatDraftStore.getState().setDraft(userId, "new", {
      text: "My saved question",
      policyId: policyOne.id,
    });
    const onSubmit = vi.fn();
    const view = render(
      <ChatForm
        userId={userId}
        slot="new"
        policies={[]}
        policiesReady={false}
        onSubmit={onSubmit}
      />,
    );

    view.rerender(
      <ChatForm
        userId={userId}
        slot="new"
        policies={[policyOne, policyTwo]}
        policiesReady
        onSubmit={onSubmit}
      />,
    );

    await waitFor(() => {
      expect(
        (screen.getByRole("combobox", {
          name: "Policy",
        }) as HTMLSelectElement).value,
      ).toBe(policyOne.id);
    });
  });

  it("shows the new account and slot draft on the first committed render", () => {
    const savedConversationId =
      "9a7f2542-b0ae-4a80-8517-308ad21532f1";
    useChatDraftStore.getState().setDraft(userId, "new", {
      text: "Account A new draft",
    });
    useChatDraftStore.getState().setDraft(userId, savedConversationId, {
      text: "Account A saved draft",
    });
    useChatDraftStore
      .getState()
      .setDraft("supabase-user-b", savedConversationId, {
        text: "Account B saved draft",
      });
    const valuesAtCommit: string[] = [];

    function ChatFormAtBoundary({
      accountId,
      slot,
    }: {
      accountId: string;
      slot: ChatDraftSlot;
    }) {
      const containerRef = useRef<HTMLDivElement>(null);
      useLayoutEffect(() => {
        const message = containerRef.current?.querySelector("textarea");
        valuesAtCommit.push(message?.value ?? "");
      }, [accountId, slot]);

      return (
        <div ref={containerRef}>
          <ChatForm
            userId={accountId}
            slot={slot}
            policies={[policyOne, policyTwo]}
            policiesReady
            onSubmit={vi.fn()}
          />
        </div>
      );
    }

    const view = render(
      <ChatFormAtBoundary accountId={userId} slot="new" />,
    );
    expect(valuesAtCommit.at(-1)).toBe("Account A new draft");

    view.rerender(
      <ChatFormAtBoundary
        accountId={userId}
        slot={savedConversationId}
      />,
    );
    expect(valuesAtCommit.at(-1)).toBe("Account A saved draft");

    view.rerender(
      <ChatFormAtBoundary
        accountId="supabase-user-b"
        slot={savedConversationId}
      />,
    );
    expect(valuesAtCommit.at(-1)).toBe("Account B saved draft");
  });

  it("does not restore a selected policy that is no longer owned", async () => {
    useChatDraftStore.getState().setDraft(userId, "new", {
      text: "Check my coverage",
      policyId: "policy-from-another-account",
    });
    const onSubmit = vi.fn();

    render(
      <ChatForm
        userId={userId}
        slot="new"
        policies={[policyOne, policyTwo]}
        policiesReady
        onSubmit={onSubmit}
      />,
    );

    expect(
      (screen.getByRole("combobox", { name: "Policy" }) as HTMLSelectElement)
        .value,
    ).toBe("");
    fireEvent.submit(screen.getByRole("form", { name: "Chat composer" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Select an available policy before sending.",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("keeps typed text and warns when session storage cannot save a draft", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is blocked.", "SecurityError");
    });

    render(
      <ChatForm
        userId={userId}
        slot="new"
        policies={[policyOne]}
        policiesReady
        onSubmit={vi.fn()}
      />,
    );

    const message = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(message, { target: { value: "Keep this while mounted" } });

    expect((message as HTMLTextAreaElement).value).toBe(
      "Keep this while mounted",
    );
    expect(
      await screen.findByText(
        "Draft saving is unavailable in this tab. Your text will not survive navigation.",
      ),
    ).toBeTruthy();
    await waitFor(() => {
      expect(useChatDraftStore.getState().getDraft(userId, "new")).toEqual({
        text: "Keep this while mounted",
        policyId: policyOne.id,
      });
    });
  });

  it("trims a valid submission and rejects a whitespace-only message", async () => {
    const onSubmit = vi.fn();
    render(
      <ChatForm
        userId={userId}
        slot="new"
        policies={[policyOne]}
        policiesReady
        onSubmit={onSubmit}
      />,
    );
    const form = screen.getByRole("form", { name: "Chat composer" });
    const message = screen.getByRole("textbox", { name: "Message" });

    fireEvent.change(message, { target: { value: "   " } });
    fireEvent.submit(form);

    expect(onSubmit).not.toHaveBeenCalled();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Enter a message.",
    );

    fireEvent.change(message, {
      target: { value: "  What does my policy cover?  " },
    });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        message: "What does my policy cover?",
        policyId: policyOne.id,
      });
    });
  });

  it("blocks an unchanged failed send, then clears the message after success", async () => {
    const onSubmit = vi
      .fn()
      .mockImplementationOnce(async () => {
        useChatDraftStore.getState().clearDraft(userId, savedConversationId);
        return "failed" as const;
      })
      .mockResolvedValueOnce("sent" as const);
    const view = render(
      <ChatForm
        userId={userId}
        slot={savedConversationId}
        policies={[]}
        policiesReady
        onSubmit={onSubmit}
      />,
    );
    const form = screen.getByRole("form", { name: "Chat composer" });
    const message = screen.getByRole("textbox", { name: "Message" });

    fireEvent.change(message, { target: { value: "A saved follow-up draft" } });
    fireEvent.submit(form);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect((message as HTMLTextAreaElement).value).toBe(
      "A saved follow-up draft",
    );
    expect(
      (screen.getByRole("button", { name: "Send" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    view.rerender(
      <ChatForm
        userId={userId}
        slot={savedConversationId}
        policies={[policyOne]}
        policiesReady
        onSubmit={onSubmit}
      />,
    );
    expect(
      useChatDraftStore
        .getState()
        .getDraft(userId, savedConversationId),
    ).toBeUndefined();

    fireEvent.change(message, {
      target: { value: "A manually changed follow-up draft" },
    });
    fireEvent.submit(form);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      expect((message as HTMLTextAreaElement).value).toBe("");
    });
  });
});
