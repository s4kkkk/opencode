import { afterEach, expect, test } from "bun:test"
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Config } from "@opencode/schema/config"
import { Schema } from "effect"
import { SessionDirectories } from "./session-directories"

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
