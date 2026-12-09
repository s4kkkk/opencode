import { chatModelAgent } from "@opencode/gui-plugins/projectless"
import { afterEach, expect, test } from "bun:test"
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Config } from "@opencode/schema/config"
import { Schema } from "effect"
import { chatModeDefaults, SessionDirectories } from "./session-directories"

const roots: string[] = []

const first = "11111111-1111-4111-8111-111111111111"

const second = "22222222-2222-4222-8222-222222222222"

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), "opencode-projectless-"))
  roots.push(root)
  const directories = new SessionDirectories(path.join(root, "session-workspaces"))

  return { root, directories }
}

test("each draft owns its directory; reopening retains files and deleting it preserves other sessions", async () => {
  const { directories } = await fixture()
  const a = await directories.create(first)
  const b = await directories.create(second)
  await writeFile(path.join(a, "notes.txt"), "keep across restarts")
  await writeFile(path.join(b, "notes.txt"), "other session")
  expect(await new SessionDirectories(directories.root).create(first)).toBe(a)
  expect(await readFile(path.join(a, "notes.txt"), "utf8")).toBe("keep across restarts")
  await directories.remove(a)
  expect(await Bun.file(path.join(a, "notes.txt")).exists()).toBe(false)
  expect(await readFile(path.join(b, "notes.txt"), "utf8")).toBe("other session")
  await directories.remove(a)
})

test("cleanup refuses user projects, the workspace root, nested paths and traversal", async () => {
  const { root, directories } = await fixture()
  const workspace = await directories.create(first)
  const project = path.join(root, first)
  await mkdir(project)
  await writeFile(path.join(project, "important.txt"), "user data")
  await writeFile(path.join(workspace, "important.txt"), "session data")

  for (const directory of [project, directories.root, path.join(workspace, first), `${directories.root}/../${first}`])
    await directories.remove(directory)
  expect(await readFile(path.join(project, "important.txt"), "utf8")).toBe("user data")
  expect(await readFile(path.join(workspace, "important.txt"), "utf8")).toBe("session data")
  await expect(directories.create("../project")).rejects.toThrow("Invalid session directory identifier")
})

test("removing a workspace does not follow symlinks to user files", async () => {
  const { root, directories } = await fixture()
  const workspace = await directories.create(first)
  const project = path.join(root, "project")
  await mkdir(project)
  await writeFile(path.join(project, "important.txt"), "user data")
  await symlink(project, path.join(workspace, "linked-project"), process.platform === "win32" ? "junction" : "dir")
  await directories.remove(workspace)
  expect(await readFile(path.join(project, "important.txt"), "utf8")).toBe("user data")
})

test("existing and new chat directories inherit the restricted agent from their shared root", async () => {
  const { root, directories } = await fixture()
  const legacy = path.join(directories.root, first)
  const project = path.join(root, "regular-project")
  await mkdir(legacy, { recursive: true })
  await mkdir(project)
  await writeFile(path.join(legacy, "notes.txt"), "keep")

  await directories.prepare()
  await directories.create(second)

  const config = Schema.decodeUnknownSync(Config.Info)(
    await Bun.file(path.join(directories.root, "opencode.json")).json(),
  )

  const agent = config.agents?.["opencode-desktop-chat"]

  expect(config.default_agent).toBe("opencode-desktop-chat")
  expect(agent?.permissions).toEqual([
    { action: "*", resource: "*", effect: "deny" },
    { action: "websearch", resource: "*", effect: "allow" },
  ])
  expect(agent?.system?.trim()).toBeTruthy()
  expect(await readFile(path.join(legacy, "notes.txt"), "utf8")).toBe("keep")
  expect(await Bun.file(path.join(project, "opencode.json")).exists()).toBe(false)
})

test("chat settings persist across launches and preserve unrelated configuration", async () => {
  const { directories } = await fixture()
  await directories.prepare()
  const file = path.join(directories.root, "opencode.json")
  const config = await Bun.file(file).json()
  await writeFile(
    file,
    JSON.stringify({
      ...config,
      instructions: ["extra.md"],
      agents: { ...config.agents, reviewer: { system: "Review only" } },
    }),
  )
  await directories.saveSettings({ system: "Custom chat prompt", tools: ["read", "websearch", "read"] })
  const reopened = new SessionDirectories(directories.root)
  expect(await reopened.settings()).toEqual({ system: "Custom chat prompt", tools: ["read", "websearch"] })
  const saved = await Bun.file(file).json()
  expect(saved.instructions).toEqual(["extra.md"])
  expect(saved.agents.reviewer.system).toBe("Review only")
  expect(saved.agents["opencode-desktop-chat"].permissions).toEqual([
    { action: "*", resource: "*", effect: "deny" },
    { action: "read", resource: "*", effect: "allow" },
    { action: "websearch", resource: "*", effect: "allow" },
  ])
  await reopened.saveSettings({ system: "No tools", tools: [] })
  expect((await reopened.settings()).tools).toEqual([])
  await reopened.saveSettings(chatModeDefaults)
  expect(await reopened.settings()).toEqual(chatModeDefaults)
})

test.each([
  { system: "  ", tools: ["websearch"] },
  { system: "Prompt", tools: ["*"] },
  { system: "Prompt", tools: ["read\nwrite"] },
])("invalid chat settings leave the saved configuration intact: %j", async (settings) => {
  const { directories } = await fixture()
  const before = await directories.settings()
  await expect(directories.saveSettings(settings)).rejects.toThrow()
  expect(await directories.settings()).toEqual(before)
})

test("model prompts persist as separate hidden chat agents and removing overrides restores inheritance", async () => {
  const { directories } = await fixture()

  const overrides = [
    { providerID: "openai", modelID: "gpt-6.2", system: "Shared GPT prompt" },
    { providerID: "gateway", modelID: "gpt-6.2", system: "Shared GPT prompt" },
  ]

  const settings = { system: "Common prompt", tools: ["websearch", "read"], overrides }
  await directories.saveSettings(settings)
  expect(await new SessionDirectories(directories.root).settings()).toEqual(settings)
  const file = path.join(directories.root, "opencode.json")
  const config = Schema.decodeUnknownSync(Config.Info)(await Bun.file(file).json())

  for (const override of overrides) {
    const agent = config.agents?.[chatModelAgent(override)]
    expect(agent?.hidden).toBe(true)
    expect(agent?.system).toBe(override.system)
    expect(agent?.model).toEqual({ providerID: override.providerID, model: override.modelID })
    expect(agent?.permissions).toEqual(config.agents?.["opencode-desktop-chat"]?.permissions)
  }

  await directories.saveSettings({ ...settings, overrides: [overrides[1]!] })
  expect((await Bun.file(file).json()).agents[chatModelAgent(overrides[0]!)]).toBeUndefined()
  await directories.saveSettings(chatModeDefaults)
  expect(await directories.settings()).toEqual(chatModeDefaults)
  expect(Object.keys((await Bun.file(file).json()).agents)).toEqual(["opencode-desktop-chat"])
})
