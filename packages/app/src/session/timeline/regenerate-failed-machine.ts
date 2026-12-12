export type RegenerateFailedState =
  | { status: "ready" }
  | { status: "sending" | "sent"; target: string }
  | { status: "disposed" }

export type RegenerateFailedEvent =
  | { type: "request"; target: string }
  | { type: "success" | "failure"; target: string }
  | { type: "dispose" }

export function transitionRegenerateFailed(
  state: RegenerateFailedState,
  event: RegenerateFailedEvent,
): RegenerateFailedState {
  if (event.type === "dispose") return { status: "disposed" }

  if (state.status === "disposed") return state

  if (event.type === "request") {
    if (state.status === "sending" || (state.status === "sent" && state.target === event.target)) return state

    return { status: "sending", target: event.target }
  }

  if (state.status !== "sending" || state.target !== event.target) return state

  return event.type === "success" ? { status: "sent", target: event.target } : { status: "ready" }
}
