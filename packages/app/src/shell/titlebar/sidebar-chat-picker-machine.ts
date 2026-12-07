export type SidebarChatPickerState = {
  projects: boolean
  chats: boolean
  expandedProjects: string[]
  query: string
  page: number
  revision: number
}

export type SidebarChatPickerEvent =
  | { type: "section.toggled"; section: "projects" | "chats" }
  | { type: "project.toggled"; project: string }
  | { type: "query.changed"; query: string }
  | { type: "more.requested" }
  | { type: "refresh.requested" }

export function createSidebarChatPickerState(): SidebarChatPickerState {
  return { projects: true, chats: true, expandedProjects: [], query: "", page: 0, revision: 0 }
}

export function transitionSidebarChatPicker(
  state: SidebarChatPickerState,
  event: SidebarChatPickerEvent,
): SidebarChatPickerState {
  if (event.type === "section.toggled") return { ...state, [event.section]: !state[event.section] }

  if (event.type === "project.toggled")
    return {
      ...state,
      expandedProjects: state.expandedProjects.includes(event.project)
        ? state.expandedProjects.filter((project) => project !== event.project)
        : [...state.expandedProjects, event.project],
    }

  if (event.type === "query.changed")
    return event.query === state.query ? state : { ...state, query: event.query, page: 0 }

  if (event.type === "more.requested") return { ...state, page: state.page + 1 }

  return { ...state, page: 0, revision: state.revision + 1 }
}
