import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";

import { type ApiPolicy } from "../../api";
import { useChatDraftStore, type ChatDraft, type ChatDraftSlot } from "../../store";

export interface ChatFormSubmission {
  message: string;
  policyId?: string;
}

export interface ChatFormProps {
  userId: string | null;
  slot: ChatDraftSlot;
  policies: ApiPolicy[];
  policiesReady: boolean;
  disabled?: boolean;
  onSubmit: (submission: ChatFormSubmission) => void | Promise<void>;
}

interface ChatFormFields {
  message: string;
  policyId: string;
}

export function ChatForm(props: ChatFormProps) {
  const formKey = JSON.stringify([props.userId, props.slot]);
  return <ChatFormFields key={formKey} {...props} />;
}

function getPolicyId(
  slot: ChatDraftSlot,
  draft: ChatDraft | undefined,
  policies: ApiPolicy[],
  policiesReady: boolean,
): string {
  if (slot !== "new") {
    return draft?.policyId ?? "";
  }

  if (!policiesReady) {
    return draft?.policyId ?? "";
  }

  if (draft?.policyId && policies.some((policy) => policy.id === draft.policyId)) {
    return draft.policyId;
  }

  return policies.length === 1 ? policies[0].id : "";
}

function ChatFormFields({
  userId,
  slot,
  policies,
  policiesReady,
  disabled = false,
  onSubmit,
}: ChatFormProps) {
  const setDraft = useChatDraftStore((state) => state.setDraft);
  const clearDraft = useChatDraftStore((state) => state.clearDraft);
  const storageAvailable = useChatDraftStore(
    (state) => state.storageAvailable,
  );
  const storedDraft = userId
    ? useChatDraftStore.getState().getDraft(userId, slot)
    : undefined;
  const {
    control,
    register,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ChatFormFields>({
    defaultValues: {
      message: storedDraft?.text ?? "",
      policyId: getPolicyId(slot, storedDraft, policies, policiesReady),
    },
    mode: "onChange",
  });
  const message = useWatch({ control, name: "message" }) ?? "";
  const policyId = useWatch({ control, name: "policyId" }) ?? "";

  useEffect(() => {
    if (slot !== "new" || !policiesReady) {
      return;
    }

    const currentPolicyId = getValues("policyId");
    if (currentPolicyId && !policies.some((policy) => policy.id === currentPolicyId)) {
      setValue("policyId", policies.length === 1 ? policies[0].id : "", {
        shouldValidate: true,
      });
      return;
    }

    if (!currentPolicyId && policies.length === 1) {
      setValue("policyId", policies[0].id, { shouldValidate: true });
    }
  }, [getValues, policies, policiesReady, setValue, slot]);

  useEffect(() => {
    if (!userId) {
      return;
    }

    if (
      slot === "new" &&
      policiesReady &&
      policyId &&
      !policies.some((policy) => policy.id === policyId)
    ) {
      return;
    }

    const currentDraft: ChatDraft = {
      text: message,
      ...(policyId ? { policyId } : {}),
    };
    const storedDraft = useChatDraftStore
      .getState()
      .getDraft(userId, slot);

    if (!currentDraft.text && !currentDraft.policyId) {
      if (storedDraft) {
        clearDraft(userId, slot);
      }
      return;
    }

    if (
      storedDraft?.text === currentDraft.text &&
      storedDraft?.policyId === currentDraft.policyId
    ) {
      return;
    }

    setDraft(userId, slot, currentDraft);
  }, [
    clearDraft,
    message,
    policies,
    policiesReady,
    policyId,
    setDraft,
    slot,
    userId,
  ]);

  const submitForm = handleSubmit(async (values) => {
    const message = values.message.trim();
    if (!message) {
      return;
    }

    if (slot === "new") {
      const selectedPolicy = policies.find(
        (policy) => policy.id === values.policyId,
      );
      if (!policiesReady || !selectedPolicy) {
        return;
      }

      await onSubmit({ message, policyId: selectedPolicy.id });
      return;
    }

    await onSubmit({ message });
  });

  const selectedPolicyIsOwned = policies.some(
    (policy) => policy.id === policyId,
  );
  const submitDisabled =
    disabled ||
    isSubmitting ||
    !message.trim() ||
    (slot === "new" &&
      (!policiesReady || !selectedPolicyIsOwned));

  return (
    <form
      aria-label="Chat composer"
      onSubmit={(event) => {
        void submitForm(event);
      }}
    >
      {slot === "new" && (
        <>
          <label htmlFor="chat-policy">Policy</label>
          <select
            id="chat-policy"
            disabled={disabled || isSubmitting || !policiesReady}
            aria-invalid={Boolean(errors.policyId)}
            aria-describedby={errors.policyId ? "chat-policy-error" : undefined}
            {...register("policyId", {
              validate: (value) =>
                slot !== "new" ||
                (policiesReady &&
                  policies.some((policy) => policy.id === value)) ||
                "Select an available policy before sending.",
            })}
          >
            <option value="">Select a policy</option>
            {policies.map((policy) => (
              <option key={policy.id} value={policy.id}>
                {policy.policy_number}
              </option>
            ))}
          </select>
          {errors.policyId && (
            <p id="chat-policy-error" role="alert">
              {errors.policyId.message}
            </p>
          )}
        </>
      )}

      <label htmlFor="chat-message">Message</label>
      <textarea
        id="chat-message"
        placeholder="Ask about your insurance..."
        disabled={disabled || isSubmitting}
        aria-invalid={Boolean(errors.message)}
        aria-describedby={errors.message ? "chat-message-error" : undefined}
        {...register("message", {
          validate: (value) =>
            Boolean(value.trim()) || "Enter a message.",
        })}
      />
      {errors.message && (
        <p id="chat-message-error" role="alert">
          {errors.message.message}
        </p>
      )}

      {userId && !storageAvailable && (
        <p role="status">
          Draft saving is unavailable in this tab. Your text will not survive
          navigation.
        </p>
      )}

      <button type="submit" disabled={submitDisabled}>
        Send
      </button>
    </form>
  );
}
