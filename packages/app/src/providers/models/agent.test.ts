import { expect, test } from "bun:test"
import { chatModelAgent } from "@opencode/gui-plugins/projectless"
import { hasCustomAgent, resolveAgent, resolveChatAgent } from "./agent"

test("hasCustomAgent detects only explicitly custom agents", () => {
  expect(hasCustomAgent([{ native: true }, { native: false }])).toBe(true)
  expect(hasCustomAgent([{ native: true }, {}])).toBe(false)
})

const agents = [{ name: "plan" }, { name: "build" }, { name: "custom" }]

const rows: { name: string; agents: { name: string }[]; requested?: string; expected: string }[] = [
  { name: "the requested available agent", agents, requested: "custom", expected: "custom" },
  { name: "build without a request", agents, requested: undefined, expected: "build" },
  { name: "build for a missing agent", agents, requested: "missing", expected: "build" },
  {
    name: "the first agent when build is unavailable",
    agents: [{ name: "custom" }],
    requested: "missing",
    expected: "custom",
  },
]

test.each(rows)("resolveAgent uses $name", (row) => {
  expect(resolveAgent(row.agents, row.requested)?.name).toBe(row.expected)
})

test("chat prompts follow the exact provider and model, with the common agent as fallback", () => {
  const model = { providerID: "openai", modelID: "gpt-6.2" }
  const other = { providerID: "gateway", modelID: "gpt-6.2" }
  const common = { name: "opencode-desktop-chat" }
  const custom = { name: chatModelAgent(model) }
  const gateway = { name: chatModelAgent(other) }
  const items = [common, custom, gateway, { name: "build" }]
  expect(resolveChatAgent(items, model)).toBe(custom)
  expect(resolveChatAgent(items, other)).toBe(gateway)
  expect(resolveChatAgent(items, { ...model, modelID: "other" })).toBe(common)
  expect(resolveChatAgent(items)).toBe(common)
  expect(resolveChatAgent([common], model)).toBe(common)
})
