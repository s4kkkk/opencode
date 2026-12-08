import type { SessionUpdateInput } from "@opencode/client/promise"
import { expect, test } from "bun:test"
import type { SessionRef } from "@opencode/plugin/gui"
import { attachable, attachesUnopened, revokeChatBrowserGrant } from "./prompt-gate"

// SAFETY: `attachable` reads only these fields of a session and its server.
const session = (
  server: { connected?: boolean; compatible?: boolean; local?: boolean },
  located = true,
  directory = "/repo",
) =>
  ({
    location: located ? { directory } : undefined,
    server: { connected: true, compatible: true, local: false, ...server },
  }) as SessionRef

const chatDirectory = "/data/yafo-desktop/session-workspaces/11111111-1111-4111-8111-111111111111"

test.each([
  ["a local chat without a project", session({ local: true }, true, chatDirectory), true, false],
  [
    "a local chat in a legacy workspace",
    session({ local: true }, true, chatDirectory.replace("yafo-desktop", "opencode-desktop-custom")),
    true,
    false,
  ],
  ["a connected, compatible server and a located session", session({}), true, true],
  ["a server that is not connected, or is reconnecting", session({ connected: false }), true, false],
  ["a server this app cannot talk to", session({ compatible: false }), true, false],
  ["a session with no location yet", session({}, false), true, false],
  ["a window that is offline, with the server on another computer", session({}), false, false],
  ["a window that is offline, with the server on this computer", session({ local: true }), false, true],
] as const)("a prompt can gain from waiting for the attachment only with %s", (_label, ref, online, expected) => {
  expect(attachable(ref, online)).toBe(expected)
})

const grant = [
  { action: "browser", resource: "*", effect: "allow" },
  { action: "skill", resource: "browser", effect: "allow" },
] satisfies NonNullable<SessionUpdateInput["permissions"]>

// SAFETY: `attachesUnopened` reads only these fields of a session, its server and that server's session data.
const tab = (input: {
  directory?: string
  running?: boolean
  connected?: boolean
  loaded?: boolean
  rules?: { action: string; resource: string; effect: string }[]
}) =>
  ({
    id: "ses_tab",
    location: { directory: input.directory ?? "/repo" },
    server: {
      connected: input.connected ?? true,
      compatible: true,
      local: true,
      data: {
        session: {
          status: (id: string) => (id === "ses_tab" && (input.running ?? true) ? "running" : "idle"),
          get: (id: string) => (id === "ses_tab" && (input.loaded ?? true) ? { permissions: input.rules } : undefined),
        },
      },
    },
  }) as SessionRef

test.each([
  ["runs in a chat without a project", tab({ directory: chatDirectory }), false],
  [
    "runs in a legacy chat workspace",
    tab({ directory: chatDirectory.replace("yafo-desktop", "opencode-desktop-custom") }),
    false,
  ],
  ["runs and no desktop has attached to it", tab({}), true],
  [
    "runs under rules that do not grant the browser",
    tab({ rules: [{ action: "browser", resource: "*", effect: "deny" }] }),
    true,
  ],
  ["is idle", tab({ running: false }), false],
  ["runs and already holds a pane's browser grant", tab({ rules: grant }), false],
  ["runs before this window has loaded its details", tab({ loaded: false }), false],
  ["runs on a server that is not connected", tab({ connected: false }), false],
] as const)(
  "a session in a tab nobody opened attaches only while it runs without a pane: it %s",
  (_label, ref, expected) => {
    expect(attachesUnopened(ref, true)).toBe(expected)
  },
)

test("revoking a chat browser grant preserves unrelated session permissions", async () => {
  const unrelated = [
    { action: "websearch", resource: "*", effect: "allow" },
    { action: "browser", resource: "*", effect: "deny" },
    { action: "skill", resource: "another-skill", effect: "allow" },
  ] satisfies NonNullable<SessionUpdateInput["permissions"]>

  const calls: SessionUpdateInput[] = []

  // SAFETY: this fixture implements the two client calls made by the revocation.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- see SAFETY above
  const ref = {
    id: "ses_chat",
    server: {
      client: {
        session: {
          get: async () => ({ permissions: [...unrelated, ...grant] }),
          update: async (input: SessionUpdateInput) => {
            calls.push(input)
          },
        },
      },
    },
  } as unknown as SessionRef

  await revokeChatBrowserGrant(ref, new AbortController().signal)
  expect(calls).toEqual([{ sessionID: "ses_chat", permissions: unrelated }])
})
