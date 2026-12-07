import { expect, test } from "bun:test"
import { removeProjectSessions } from "./delete-project-sessions"
import type { SessionListInput } from "@opencode/client/promise"

test("collects all pages and archived sessions before removing roots, whose forks cascade", async () => {
  const queries: SessionListInput[] = []
  const removed: string[] = []

  const ids = await removeProjectSessions({
    project: { id: "repo", worktree: "/repo" },
    list: async (query) => {
      queries.push(query)
      expect(removed).toEqual([])

      return query.cursor
        ? { data: [{ id: "archived" }, { id: "fork", parentID: "root" }], cursor: {} }
        : { data: [{ id: "root" }], cursor: { next: "next-page" } }
    },
    remove: async (id) => {
      removed.push(id)
    },
  })

  expect(ids).toEqual(["root", "archived", "fork"])
  expect(removed).toEqual(["root", "archived"])
  expect(queries.map((query) => query.cursor)).toEqual([undefined, "next-page"])
  queries.forEach((query) => {
    expect(query.project).toBe("repo")
    expect(query.archived).toBeUndefined()
    expect(query.parentID).toBeUndefined()
  })
})

test("global projects are scoped by directory so unrelated folders are untouched", async () => {
  await removeProjectSessions({
    project: { id: "global", worktree: "/one-folder" },
    list: async (query) => {
      expect(query.directory).toBe("/one-folder")
      expect(query.project).toBeUndefined()

      return { data: [], cursor: {} }
    },
    remove: async () => {
      throw new Error("must not remove anything")
    },
  })
})

test("a failed inventory deletes nothing and a failed removal is propagated", async () => {
  const removed: string[] = []
  await expect(
    removeProjectSessions({
      project: { id: "repo", worktree: "/repo" },
      list: async (query) => {
        if (query.cursor) throw new Error("inventory unavailable")

        return { data: [{ id: "root" }], cursor: { next: "next" } }
      },
      remove: async (id) => {
        removed.push(id)
      },
    }),
  ).rejects.toThrow("inventory unavailable")
  expect(removed).toEqual([])
  await expect(
    removeProjectSessions({
      project: { id: "repo", worktree: "/repo" },
      list: async () => ({ data: [{ id: "root" }, { id: "other" }], cursor: {} }),
      remove: async () => {
        throw new Error("remove failed")
      },
    }),
  ).rejects.toThrow("remove failed")
})
