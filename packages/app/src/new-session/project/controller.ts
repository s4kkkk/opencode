import { createMemo } from "solid-js"
import { usePlatform } from "@/runtime/platform/platform"
import { useLanguage } from "@/runtime/i18n/language"
import { uuid } from "@opencode/util/uuid"
import { PROJECTLESS } from "../projectless"
import { useDirectoryPicker } from "@/workspaces/selection/picker"
import { type ServerCtx, useGlobal } from "@/runtime/server/runtime"
import { useServer } from "@/runtime/server/current"
import { useServerSDK } from "@/runtime/server/client"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { isServerFailed } from "@/runtime/server/health-machine"
import { useWorkspaceLocation } from "@/workspaces/location"
import { workspaceSelectionDestination } from "@/workspaces/paths"
import { useTabs } from "@/shell/tabs/tabs"
import type { PromptProjectControls, PromptServer } from "./selector"

export function createComposerProjectControls(props: { draftId: string; worktree: () => string }) {
  const servers = useServers()
  const platform = usePlatform()
  const language = useLanguage()
  const serverSDK = useServerSDK()
  const location = useWorkspaceLocation()
  const tabs = useTabs()
  const global = useGlobal()
  const pickDirectory = useDirectoryPicker()
  const projectServer = () => serverSDK.server
  const projectServerCtx = useServer().ctx

  // Every server project, one per directory, marked as used by this client or not; the selector orders them.
  const listed = (ctx: ServerCtx, server?: PromptServer) => {
    const used = ctx.projects.used()
    const ids = new Set(used.map((project) => project.id))

    return [
      ...used.map((project) => ({ ...project, used: true, server })),
      ...ctx.projects
        .unique()
        .filter((project) => !ids.has(project.id))
        .map((project) => ({ ...project, used: false, server })),
    ]
  }

  function promptServer(connection: ServerConnection.Any): PromptServer {
    return {
      key: ServerConnection.key(connection),
      name: servers.label(connection),
      hint: servers.hint(connection),
      kind: servers.current(connection) ? "current" : connection.type === "plugin" ? "plugin" : "remote",
      label: connection.label,
    }
  }

  // Servers that are down or still connecting contribute nothing.
  const ready = createMemo(() =>
    servers.visible.filter(
      (connection) =>
        !!ServerConnection.http(connection) && !isServerFailed(global.servers.health[ServerConnection.key(connection)]),
    ),
  )

  const projects = createMemo(() => {
    if (servers.visible.length <= 1) return listed(projectServerCtx)

    return ready().flatMap((connection) => {
      const ctx = global.serverCtx(ServerConnection.key(connection))

      return ctx ? listed(ctx, promptServer(connection)) : []
    })
  })

  const selectProject = async (directory: string, serverKey?: string, workspace?: string) => {
    if (directory === PROJECTLESS && platform.createSessionDirectory) {
      const directory = await platform.createSessionDirectory(uuid())
      tabs.updateDraft(props.draftId, { directory, worktree: "main", branch: undefined })

      return
    }

    const connection = serverKey
      ? servers.list.find((connection) => ServerConnection.key(connection) === serverKey)
      : projectServer()

    if (!connection) return

    global.serverCtx(ServerConnection.key(connection))?.projects.touch(directory)
    tabs.updateDraft(props.draftId, {
      server: ServerConnection.key(connection),
      directory,
      worktree: workspace ?? workspaceSelectionDestination(props.worktree(), location().directory),
      branch: undefined,
    })
  }

  const addProject = (title: string, serverKey?: string) => {
    const connection = serverKey
      ? servers.list.find((connection) => ServerConnection.key(connection) === serverKey)
      : projectServer()

    if (!connection) return
    const server = ServerConnection.key(connection)
    const ctx = global.serverCtx(server)

    if (!ctx) return
    pickDirectory({
      server: connection,
      location: ServerConnection.key(connection) === ServerConnection.key(projectServer()) ? location().ref : undefined,
      title,
      onSelect: async (result) => {
        const directory = Array.isArray(result) ? result[0] : result

        if (!directory) return
        const added = await ctx.projects.add(directory)

        // The provider and agent catalogs are keyed by the directory returned by the harness.
        if (added)
          tabs.updateDraft(props.draftId, { server, directory: added.directory, worktree: "main", branch: undefined })
      },
    })
  }

  return createMemo<PromptProjectControls>(() => ({
    available: [
      ...(platform.createSessionDirectory && servers.current(projectServer())
        ? [{ worktree: PROJECTLESS, name: language.t("session.new.noProject"), used: true }]
        : []),
      ...projects(),
    ],
    servers: servers.visible.length > 1 ? ready().map(promptServer) : undefined,
    directory: location().directory,
    projectID: location().current?.project.id,
    server: servers.visible.length > 1 ? ServerConnection.key(projectServer()) : undefined,
    select: selectProject,
    add: addProject,
  }))
}
