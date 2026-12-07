import { useDialog, useDialogLayer } from "@opencode/ui/context/dialog"
import { useNavigate } from "@solidjs/router"
import { displayName } from "@opencode/ui/project-avatar"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { useLayout } from "@/shell/state/layout"
import { matchesCommandPaletteEntry } from "./search"
import { startTransition } from "solid-js"
import { useGlobal } from "@/runtime/server/runtime"
import { useLanguage } from "@/runtime/i18n/language"
import { useTabs } from "@/shell/tabs/tabs"
import { createAllServerSessionEntries, type CommandPaletteEntry } from "./palette"
import { CommandPaletteView } from "./dialog"

const RECENT_LIMIT = 10

export function DialogSessionSearch() {
  const dialog = useDialog()
  const layer = useDialogLayer()
  const global = useGlobal()
  const language = useLanguage()
  const tabs = useTabs()
  const layout = useLayout()
  const navigate = useNavigate()
  const servers = useServers()
  const sessions = createAllServerSessionEntries({ includeArchived: true, recentLimit: RECENT_LIMIT })

  const items = (query: string) => {
    const matches = sessions.items(query)

    if (!query) return matches

    const projects = servers.visible.flatMap((connection) => {
      const server = ServerConnection.key(connection)
      const ctx = global.serverCtx(server)

      return (ctx?.projects.unique() ?? [])
        .map(
          (project): CommandPaletteEntry => ({
            id: JSON.stringify(["project", server, project.worktree]),
            type: "project",
            title: displayName(project),
            description: project.worktree,
            category: language.t("sidebar.browser.projects"),
            directory: project.worktree,
            server,
          }),
        )
        .filter((entry) => matchesCommandPaletteEntry(entry, query))
    })

    return [...projects, ...matches]
  }

  const select = (item: CommandPaletteEntry | undefined) => {
    if (dialog.closing || !item?.server) return

    if (item.type === "project" && item.directory) {
      global.serverCtx(item.server)?.projects.touch(item.directory)
      layout.home.setSelection({ server: item.server, directory: item.directory })
      dialog.close(layer?.id)
      navigate("/")

      return
    }

    if (!item.sessionID) return

    const { server, sessionID } = item
    const directory = item.project?.worktree ?? item.directory

    dialog.close(layer?.id)

    if (directory) global.serverCtx(server)?.projects.touch(directory)
    void startTransition(() => tabs.select(tabs.addSessionTab({ server, sessionId: sessionID })))
  }

  // Each server is its own source, so a slow or failing server never holds back or hides another's sessions.
  return (
    <CommandPaletteView
      placeholder={language.t("palette.search.projectsAndSessions")}
      items={items}
      sources={sessions.sources}
      highlight={() => {}}
      select={select}
      close={() => dialog.close(layer?.id)}
      unhide={(entry) => {
        const server = entry.server
        const id = entry.sessionID

        if (!server || !id || !global.sessionPreferences.hidden(server, id)) return

        return () => {
          global.sessionPreferences.update("hidden", server, id, false)
          dialog.close(layer?.id)
        }
      }}
    />
  )
}
