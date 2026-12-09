import { expect, test } from "bun:test"
import { transitionChatMode } from "./machine"

const configuration = {
  current: { system: "Current prompt", tools: ["read"] },
  defaults: { system: "Default prompt", tools: ["websearch"] },
}

test("failed saves retain edits, a retry succeeds, and saving ignores further edits and submissions", () => {
  const loaded = transitionChatMode({ status: "loading" }, { type: "loaded", configuration })
  const draft = { system: "Edited prompt", tools: [] }
  const edited = transitionChatMode(loaded, { type: "edit", draft })
  const saving = transitionChatMode(edited, { type: "save" })
  expect(saving.status).toBe("saving")
  expect(transitionChatMode(saving, { type: "save" })).toBe(saving)
  expect(transitionChatMode(saving, { type: "edit", draft: configuration.defaults })).toBe(saving)
  const failed = transitionChatMode(saving, { type: "failed" })
  expect(failed).toMatchObject({ status: "ready", draft, notice: "error" })
  const saved = transitionChatMode(transitionChatMode(failed, { type: "save" }), { type: "saved" })
  expect(saved).toMatchObject({ status: "ready", draft, configuration: { current: draft }, notice: "saved" })
})

test("reset replaces the draft and an empty prompt cannot be submitted", () => {
  const loaded = transitionChatMode({ status: "loading" }, { type: "loaded", configuration })
  expect(transitionChatMode(loaded, { type: "edit", draft: configuration.defaults })).toMatchObject({
    draft: configuration.defaults,
  })
  const empty = transitionChatMode(loaded, { type: "edit", draft: { system: " ", tools: [] } })
  expect(transitionChatMode(empty, { type: "save" })).toBe(empty)

  const invalidOverride = transitionChatMode(loaded, {
    type: "edit",
    draft: { ...configuration.current, overrides: [{ providerID: "openai", modelID: "gpt", system: " " }] },
  })

  expect(transitionChatMode(invalidOverride, { type: "save" })).toBe(invalidOverride)
})

test("closing the editor ignores late load and save completions", () => {
  const disposed = transitionChatMode({ status: "loading" }, { type: "dispose" })
  expect(transitionChatMode(disposed, { type: "loaded", configuration })).toBe(disposed)
  expect(transitionChatMode(disposed, { type: "saved" })).toBe(disposed)
  expect(transitionChatMode(disposed, { type: "failed" })).toBe(disposed)
  expect(transitionChatMode({ status: "loading" }, { type: "failed" })).toEqual({ status: "failed" })
})
