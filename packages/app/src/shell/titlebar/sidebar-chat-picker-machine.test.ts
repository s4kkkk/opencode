import { expect, test } from "bun:test"
import { createSidebarChatPickerState, transitionSidebarChatPicker } from "./sidebar-chat-picker-machine"

test("projects and chats collapse independently and preserve expanded project branches", () => {
  const initial = createSidebarChatPickerState()
  const branch = transitionSidebarChatPicker(initial, { type: "project.toggled", project: "repo-a" })
  const projects = transitionSidebarChatPicker(branch, { type: "section.toggled", section: "projects" })
  expect(projects.projects).toBe(false)
  expect(projects.chats).toBe(true)
  expect(projects.expandedProjects).toEqual(["repo-a"])
  const closed = transitionSidebarChatPicker(projects, { type: "section.toggled", section: "chats" })
  expect(closed.projects).toBe(false)
  expect(closed.chats).toBe(false)
  const reopened = transitionSidebarChatPicker(closed, { type: "section.toggled", section: "projects" })
  expect(reopened.expandedProjects).toEqual(["repo-a"])
  expect(
    transitionSidebarChatPicker(reopened, { type: "project.toggled", project: "repo-a" }).expandedProjects,
  ).toEqual([])
})

test("a new search and a session refresh reset pagination while preserving the navigation tree", () => {
  const initial = createSidebarChatPickerState()
  const more = transitionSidebarChatPicker(initial, { type: "more.requested" })
  expect(more.page).toBe(1)
  const search = transitionSidebarChatPicker(more, { type: "query.changed", query: "hello" })
  expect(search.query).toBe("hello")
  expect(search.page).toBe(0)
  expect(transitionSidebarChatPicker(search, { type: "query.changed", query: "hello" })).toBe(search)

  const refresh = transitionSidebarChatPicker(transitionSidebarChatPicker(search, { type: "more.requested" }), {
    type: "refresh.requested",
  })

  expect(refresh.page).toBe(0)
  expect(refresh.query).toBe("hello")
  expect(refresh.revision).toBe(1)
})
