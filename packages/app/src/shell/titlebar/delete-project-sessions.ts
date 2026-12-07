import type { SessionInfo, SessionListInput } from "@opencode/client/promise"

/** Snapshot every page before deletion changes the session index. Omitted archived includes both states. */
export async function removeProjectSessions(input: {
  project: { id: string; worktree: string }
  list: (query: SessionListInput) => Promise<{
    data: Pick<SessionInfo, "id" | "parentID">[]
    cursor: { next?: string | null }
  }>
  remove: (id: string) => Promise<void>
}) {
  const sessions: Pick<SessionInfo, "id" | "parentID">[] = []
  let cursor: string | undefined

  do {
    const page = await input.list({
      ...(input.project.id === "global" ? { directory: input.project.worktree } : { project: input.project.id }),
      limit: 100,
      cursor,
    })

    sessions.push(...page.data)
    cursor = page.cursor.next ?? undefined
  } while (cursor)

  const ids = new Set(sessions.map((session) => session.id))

  // Removing a parent already removes its children in the harness.
  for (const session of sessions.filter((session) => !session.parentID || !ids.has(session.parentID))) {
    await input.remove(session.id)
  }

  return [...ids]
}
