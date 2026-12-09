import type { ChatModeConfiguration, ChatModeSettings } from "@/runtime/platform/platform"

type Editor = { configuration: ChatModeConfiguration; draft: ChatModeSettings }

export type ChatModeState =
  | { status: "loading" }
  | { status: "failed" }
  | ({ status: "ready"; notice?: "saved" | "error" } & Editor)
  | ({ status: "saving" } & Editor)
  | { status: "disposed" }

export type ChatModeEvent =
  | { type: "loaded"; configuration: ChatModeConfiguration }
  | { type: "failed" }
  | { type: "edit"; draft: ChatModeSettings }
  | { type: "save" }
  | { type: "saved" }
  | { type: "dispose" }

export function validChatModeDraft(draft: ChatModeSettings) {
  return !!draft.system.trim() && (draft.overrides ?? []).every((item) => !!item.system.trim())
}

export function transitionChatMode(state: ChatModeState, event: ChatModeEvent): ChatModeState {
  if (event.type === "dispose") return { status: "disposed" }

  if (state.status === "disposed") return state

  if (event.type === "loaded" && state.status === "loading")
    return {
      status: "ready",
      configuration: event.configuration,
      draft: { ...event.configuration.current, tools: [...event.configuration.current.tools] },
    }

  if (event.type === "failed") {
    if (state.status === "loading") return { status: "failed" }

    if (state.status === "saving") return { ...state, status: "ready", notice: "error" }
  }

  if (state.status === "ready") {
    if (event.type === "edit") return { ...state, draft: event.draft, notice: undefined }

    if (event.type === "save" && validChatModeDraft(state.draft)) return { ...state, status: "saving" }
  }

  if (state.status === "saving" && event.type === "saved")
    return {
      ...state,
      status: "ready",
      configuration: { ...state.configuration, current: state.draft },
      notice: "saved",
    }

  return state
}
