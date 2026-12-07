import { createEffect, createMemo, createResource, createSignal, For, onCleanup, Show } from "solid-js"
import type { SessionInfo } from "@opencode/client/promise"
import { Menu } from "@opencode/ui/menu"
import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Dialog, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { useSettingsSurface } from "@/settings/surface"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"
import { sessionTreeIDs } from "@/session/requests/session-request-tree"
import { notifySessionTabsRemoved } from "./session-events"
import { removeProjectSessions } from "./delete-project-sessions"
import { TabNavItem } from "./tab-nav"
import { tabHref } from "@/shell/tabs/tabs"
import { Icon } from "@opencode/ui/icon"
import { Loader } from "@opencode/ui/loader"
import { TextInput } from "@opencode/ui/text-input"
import { displayName } from "@opencode/ui/project-avatar"
import { isSessionDirectory } from "@/new-session/projectless"
import { useLanguage } from "@/runtime/i18n/language"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { useGlobal, type ServerCtx } from "@/runtime/server/runtime"
import { useTabs } from "@/shell/tabs/tabs"
import { useCurrentRoute } from "@/shell/state/layout"
import { sessionLabel } from "@/session/title"
import {
  createSidebarChatPickerState,
  transitionSidebarChatPicker,
  type SidebarChatPickerEvent,
} from "./sidebar-chat-picker-machine"

type ChatChoice = { server: ServerConnection.Key; ctx: ServerCtx; session: SessionInfo }

type SidebarPage = {
  target: string
  query: string
  page: number
  items: ChatChoice[]
  cursors: Record<string, string>
}

type SidebarRow = {
  key: string
  label: string
  project: string | undefined
  directory: string
  updated: number
  item: ChatChoice
}

/** An inline tree of saved sessions, independent of which tabs are open. */
export function SidebarChatPicker() {
  const language = useLanguage()
  const servers = useServers()
  const global = useGlobal()
  const tabs = useTabs()
  const route = useCurrentRoute()
  const dialog = useDialog()
  const settings = useSettingsSurface()
  const [state, setState] = createSignal(createSidebarChatPickerState())
  const dispatch = (event: SidebarChatPickerEvent) => setState((state) => transitionSidebarChatPicker(state, event))

  const connections = createMemo(() =>
    servers.visible.flatMap((connection) => {
      const key = ServerConnection.key(connection)
      const ctx = global.serverCtx(key)

      return ctx ? [{ key, ctx, label: servers.label(connection) }] : []
    }),
  )

  const target = () =>
    connections()
      .map((connection) => connection.key)
      .join("\0")

  let scrollRoot!: HTMLDivElement
  let loadMoreMarker!: HTMLDivElement

  const controllers = new Set<AbortController>()
  onCleanup(() => controllers.forEach((controller) => controller.abort()))

  const query = createMemo(() => state().query.trim())

  // Expanding a section must not cause another server request.
  const request = createMemo(
    () =>
      connections().length
        ? { target: target(), query: query(), page: state().page, revision: state().revision }
        : undefined,
    undefined,
    {
      equals: (a, b) =>
        a?.target === b?.target && a?.query === b?.query && a?.page === b?.page && a?.revision === b?.revision,
    },
  )

  const [sessions] = createResource(request, async (source, previous): Promise<SidebarPage> => {
    controllers.forEach((controller) => controller.abort())
    const controller = new AbortController()
    controllers.add(controller)
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
    const before = previous.value

    const append = before?.target === source.target && before.query === source.query && source.page === before.page + 1

    const responses = await Promise.all(
      connections().map(async (connection) => {
        const cursor = append ? before.cursors[connection.key] : undefined

        if (append && !cursor) return { connection, result: undefined }

        const result = await connection.ctx.sdk.api.session.list(
          {
            parentID: null,
            archived: false,
            order: "desc",
            search: source.query || undefined,
            limit: 50,
            cursor,
          },
          { signal },
        )

        return { connection, result }
      }),
    ).finally(() => controllers.delete(controller))

    const items = responses.flatMap(
      ({ connection, result }) =>
        result?.data.map((session) => ({ server: connection.key, ctx: connection.ctx, session })) ?? [],
    )

    return {
      target: source.target,
      query: source.query,
      page: source.page,
      items: [
        ...new Map(
          [...(append ? before.items : []), ...items].map((item) => [`${item.server}\0${item.session.id}`, item]),
        ).values(),
      ],
      cursors: Object.fromEntries(
        responses.flatMap(({ connection, result }) =>
          result?.cursor.next ? [[connection.key, result.cursor.next]] : [],
        ),
      ),
    }
  })

  // Resource state owns the request lifecycle. Never suspend the sidebar while searching or paging.
  const loaded = () => (sessions.state === "ready" || sessions.state === "refreshing" ? sessions.latest : undefined)
  createEffect(() => {
    connections().forEach((connection) =>
      onCleanup(
        connection.ctx.sdk.event.listen((event) => {
          if (
            [
              "session.created",
              "session.deleted",
              "session.renamed",
              "session.archived",
              "session.unarchived",
              "session.moved",
            ].includes(event.type)
          )
            dispatch({ type: "refresh.requested" })
        }),
      ),
    )
  })

  createEffect(() => {
    if (sessions.state !== "ready" || !Object.keys(loaded()?.cursors ?? {}).length) return

    if (!state().projects && !state().chats) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !sessions.loading) dispatch({ type: "more.requested" })
      },
      { root: scrollRoot, rootMargin: "80px" },
    )

    observer.observe(loadMoreMarker)
    onCleanup(() => observer.disconnect())
  })

  const projectKey = (server: string, directory: string) => `${server}\0${directory}`

  const projects = createMemo(() =>
    connections().flatMap((connection) =>
      connection.ctx.projects.used().map((project) => ({
        ctx: connection.ctx,
        server: connection.key,
        project,
        key: projectKey(connection.key, project.worktree),
        label: connections().length > 1 ? `${displayName(project)} · ${connection.label}` : displayName(project),
      })),
    ),
  )

  const rows = createMemo<SidebarRow[]>(() => {
    const search = query().toLowerCase()

    const saved: SidebarRow[] = (loaded()?.items ?? []).flatMap((item) => {
      const session = item.ctx.data.session.get(item.session.id) ?? item.session
      const label = sessionLabel(session)

      if (search && !label.toLowerCase().includes(search)) return []
      const project = item.ctx.projects.forSession(session)

      return [
        {
          item: { ...item, session },
          key: `${item.server}\0${session.id}`,
          label,
          directory: session.location.directory,
          updated: session.time.updated,
          project: isSessionDirectory(session.location.directory)
            ? undefined
            : projectKey(item.server, project?.worktree ?? session.location.directory),
        },
      ]
    })

    return saved.sort((a, b) => b.updated - a.updated)
  })

  const grouped = createMemo(() => {
    const groups = new Map<string, SidebarRow[]>()
    rows().forEach((row) => {
      if (!row.project) return
      const group = groups.get(row.project)

      if (group) group.push(row)
      else groups.set(row.project, [row])
    })

    return groups
  })

  const standalone = createMemo(() => rows().filter((row) => !row.project))

  const visibleProjects = createMemo(() =>
    projects().filter(
      (project) =>
        !state().query.trim() ||
        project.label.toLowerCase().includes(state().query.trim().toLowerCase()) ||
        grouped().has(project.key),
    ),
  )

  const active = (row: SidebarRow) => {
    const current = route()

    return current.type === "session" && current.server === row.item.server && current.sessionId === row.item.session.id
  }

  const open = (row: SidebarRow) => {
    row.item.ctx.data.session.remember(row.item.session)
    tabs.select(tabs.addSessionTab({ server: row.item.server, sessionId: row.item.session.id }))
  }

  const deleteSession = (item: ChatChoice) =>
    dialog.show(() => (
      <Dialog fit>
        <DialogHeader hideClose>
          <DialogTitleGroup
            title={language.t("session.delete.title")}
            description={language.t("session.delete.confirm", { name: sessionLabel(item.session) })}
          />
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" autofocus onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              dialog.close()
              const ids = sessionTreeIDs(item.ctx.data.session.list(), item.session.id)

              try {
                await item.ctx.data.session.remove(item.session.id)
                notifySessionTabsRemoved({
                  server: item.server,
                  directory: item.session.location.directory,
                  sessionIDs: ids,
                })
                dispatch({ type: "refresh.requested" })
              } catch (cause) {
                showToast({
                  title: language.t("session.delete.failed.title"),
                  description: errorMessage(cause, language.t("session.delete.failed.title")),
                })
              }
            }}
          >
            {language.t("session.delete.button")}
          </Button>
        </DialogFooter>
      </Dialog>
    ))

  const deleteProject = (project: ReturnType<typeof projects>[number]) =>
    dialog.show(() => {
      const [deleting, setDeleting] = createSignal(false)

      return (
        <Dialog fit preventBackdropDismiss={deleting()}>
          <DialogHeader hideClose>
            <DialogTitleGroup
              title={language.t("sidebar.project.delete.title")}
              description={language.t("sidebar.project.delete.confirm", { name: project.label })}
            />
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" disabled={deleting()} onClick={() => dialog.close()}>
              {language.t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={deleting()}
              onClick={async () => {
                setDeleting(true)

                try {
                  const ids = await removeProjectSessions({
                    project: project.project,
                    list: (query) => project.ctx.sdk.api.session.list(query),
                    remove: async (id) => {
                      await project.ctx.data.session.remove(id)
                    },
                  })

                  notifySessionTabsRemoved({
                    server: project.server,
                    directory: project.project.worktree,
                    sessionIDs: ids,
                  })
                  project.ctx.projects.forget(project.project)
                  dispatch({ type: "refresh.requested" })
                  dialog.close()
                } catch (cause) {
                  showToast({
                    title: language.t("session.delete.failed.title"),
                    description: errorMessage(cause, language.t("session.delete.failed.title")),
                  })
                } finally {
                  setDeleting(false)
                }
              }}
            >
              {language.t("common.delete")}
            </Button>
          </DialogFooter>
        </Dialog>
      )
    })

  const renderRow = (row: SidebarRow) => {
    const tab = { type: "session" as const, server: row.item.server, sessionId: row.item.session.id }

    return (
      <TabNavItem
        href={tabHref(tab)}
        server={row.item.server}
        session={row.item.session}
        preparing={false}
        unread={false}
        attention={false}
        loading={false}
        hideAvatar
        hideClose
        active={active(row)}
        orientation="vertical"
        onNavigate={() => open(row)}
        onClose={() => {
          const index = tabs.store.findIndex(
            (entry) => entry.type === "session" && entry.server === tab.server && entry.sessionId === tab.sessionId,
          )

          if (index !== -1) tabs.closeTab(index)
        }}
        onDelete={() => deleteSession(row.item)}
      />
    )
  }

  return (
    <div
      ref={scrollRoot}
      onContextMenu={(event) => {
        if (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable=true]")) return

        event.preventDefault()
      }}
      data-scrollable
      class="[&_[data-slot=project-avatar-slot]]:hidden min-h-0 w-full flex-1 overflow-y-auto text-[13px] leading-[var(--line-height-base)] [app-region:no-drag]"
    >
      <div class="mb-2">
        <TextInput
          aria-label={language.t("session.search.placeholder")}
          placeholder={language.t("session.search.placeholder")}
          leadingIcon={<Icon name="magnifying-glass" />}
          value={state().query}
          onInput={(event) => dispatch({ type: "query.changed", query: event.currentTarget.value })}
        />
      </div>
      <For each={["projects", "chats"] as const}>
        {(section) => (
          <section class="mb-1">
            <button
              type="button"
              class="mb-1 flex h-8 items-center gap-1.5 rounded px-2 text-v2-text-text-muted hover:text-v2-text-text-base"
              aria-expanded={state()[section]}
              onClick={() => dispatch({ type: "section.toggled", section })}
            >
              <span>{language.t(section === "projects" ? "sidebar.browser.projects" : "sidebar.browser.chats")}</span>
              <Icon name={state()[section] ? "chevron-down" : "chevron-right"} />
            </button>
            <Show when={state()[section]}>
              <Show
                when={section === "projects"}
                fallback={
                  <For
                    each={standalone()}
                    fallback={
                      !sessions.loading && (
                        <div class="px-3 py-1 text-v2-text-text-faint">{language.t("palette.empty")}</div>
                      )
                    }
                  >
                    {renderRow}
                  </For>
                }
              >
                <For
                  each={visibleProjects()}
                  fallback={
                    <div class="px-3 py-1 text-v2-text-text-faint">{language.t("settings.projects.empty")}</div>
                  }
                >
                  {(project) => (
                    <Menu.Context modal={false}>
                      <Menu.Context.Trigger
                        as="button"
                        type="button"
                        class="flex h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-start hover:bg-v2-overlay-simple-overlay-hover"
                        aria-expanded={state().expandedProjects.includes(project.key)}
                        onClick={() => dispatch({ type: "project.toggled", project: project.key })}
                      >
                        <Icon name="folder" class="shrink-0" />
                        <span class="min-w-0 flex-1 truncate">{project.label}</span>
                        <Icon
                          name={state().expandedProjects.includes(project.key) ? "chevron-down" : "chevron-right"}
                          class="shrink-0 text-v2-icon-icon-muted"
                        />
                      </Menu.Context.Trigger>
                      <Menu.Context.Portal>
                        <Menu.Context.Content>
                          <Menu.Item
                            onSelect={() =>
                              tabs.newDraft({ server: project.server, directory: project.project.worktree })
                            }
                          >
                            {language.t("command.session.new")}
                          </Menu.Item>
                          <Menu.Item
                            onSelect={() =>
                              settings.openProject({ server: project.server, project: project.project.worktree })
                            }
                          >
                            {language.t("dialog.project.edit.title")}
                          </Menu.Item>
                          <Menu.Separator />
                          <Menu.Item onSelect={() => deleteProject(project)}>{language.t("common.delete")}…</Menu.Item>
                          <Menu.Item onSelect={() => project.ctx.projects.hide(project.project)}>
                            {language.t("common.close")}
                          </Menu.Item>
                        </Menu.Context.Content>
                      </Menu.Context.Portal>
                      <Show when={state().expandedProjects.includes(project.key)}>
                        <div class="ms-4">
                          <For
                            each={grouped().get(project.key) ?? []}
                            fallback={
                              !sessions.loading && (
                                <div class="px-3 py-1 text-v2-text-text-faint">{language.t("palette.empty")}</div>
                              )
                            }
                          >
                            {renderRow}
                          </For>
                        </div>
                      </Show>
                    </Menu.Context>
                  )}
                </For>
              </Show>
            </Show>
          </section>
        )}
      </For>
      <Show when={state().projects || state().chats}>
        <Show when={sessions.loading}>
          <div class="flex h-8 items-center gap-2 px-3 text-v2-text-text-muted">
            <Loader />
            <span>{language.t("common.loading")}</span>
          </div>
        </Show>
        <Show when={sessions.state === "errored"}>
          <button
            type="button"
            class="h-8 px-3 text-v2-text-text-muted"
            onClick={() => dispatch({ type: "refresh.requested" })}
          >
            {language.t("common.retry")}
          </button>
        </Show>
      </Show>
      <div ref={loadMoreMarker} class="h-px" aria-hidden="true" />
    </div>
  )
}
