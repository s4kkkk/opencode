import { expect, test } from "bun:test"
import { transitionRegenerateFailed } from "./regenerate-failed-machine"

test("regeneration rejects double clicks and consumes an accepted failed turn", () => {
  const sending = transitionRegenerateFailed({ status: "ready" }, { type: "request", target: "question-1" })
  expect(sending.status).toBe("sending")
  expect(transitionRegenerateFailed(sending, { type: "request", target: "question-1" })).toBe(sending)
  expect(transitionRegenerateFailed(sending, { type: "request", target: "question-2" })).toBe(sending)
  const sent = transitionRegenerateFailed(sending, { type: "success", target: "question-1" })
  expect(sent.status).toBe("sent")
  expect(transitionRegenerateFailed(sent, { type: "request", target: "question-1" })).toBe(sent)
  expect(transitionRegenerateFailed(sent, { type: "request", target: "question-2" }).status).toBe("sending")
})

test("failed admission permits another attempt, and stale results cannot settle another target", () => {
  const sending = transitionRegenerateFailed({ status: "ready" }, { type: "request", target: "question-1" })
  expect(transitionRegenerateFailed(sending, { type: "failure", target: "question-2" })).toBe(sending)
  const ready = transitionRegenerateFailed(sending, { type: "failure", target: "question-1" })
  expect(ready.status).toBe("ready")
  expect(transitionRegenerateFailed(ready, { type: "request", target: "question-1" }).status).toBe("sending")
  const disposed = transitionRegenerateFailed(sending, { type: "dispose" })
  expect(transitionRegenerateFailed(disposed, { type: "success", target: "question-1" })).toBe(disposed)
  expect(transitionRegenerateFailed(disposed, { type: "request", target: "question-2" })).toBe(disposed)
})
