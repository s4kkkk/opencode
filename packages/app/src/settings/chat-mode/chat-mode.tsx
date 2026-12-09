import { useDialog } from "@opencode/ui/context/dialog"
import { ChatPromptDialog } from "./prompt-dialog"
import { Loader } from "@opencode/ui/loader"
import { Button } from "@opencode/ui/button"
import { Switch } from "@opencode/ui/switch"
import { For, Show, createMemo, onCleanup, onMount } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { chatModelAgent } from "@opencode/gui-plugins/projectless"
import { useModels } from "@/providers/models/models"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform, type ChatModeSettings } from "@/runtime/platform/platform"
import { SettingsList } from "../list"
import { transitionChatMode, validChatModeDraft, type ChatModeEvent, type ChatModeState } from "./machine"
import "./chat-mode.css"

const tools = [
  "websearch",
  "webfetch",
  "read",
  "glob",
  "grep",
  "write",
  "edit",
  "patch",
  "shell",
  "question",
  "skill",
  "subagent",
  "cancel",
  "todowrite",
  "generate_image",
  "generate_video",
]

type ChatModel = { providerID: string; modelID: string; label: string }

export function SettingsChatModeCatalog(props: { active: boolean }) {
  const models = useModels()

  const choices = createMemo(() =>
    models.list().map((model) => ({
      providerID: model.provider.id,
      modelID: model.id,
      label: `${model.provider.name} / ${model.name}`,
    })),
  )

  return <SettingsChatMode active={props.active} models={choices()} />
}

export function SettingsChatMode(props: { active: boolean; models?: readonly ChatModel[] }) {
  return (
    <Show when={props.active}>
      <ChatModeEditor models={props.models ?? []} />
    </Show>
  )
}

function ChatModeEditor(props: { models: readonly ChatModel[] }) {
  const dialog = useDialog()
  const platform = usePlatform()
  const language = useLanguage()

  const [store, setStore] = createStore<{ value: ChatModeState }>({
    value: { status: "loading" },
  })

  const dispatch = (event: ChatModeEvent) => setStore("value", reconcile(transitionChatMode(store.value, event)))

  const editor = createMemo(() => {
    const state = store.value

    return state.status === "ready" || state.status === "saving" ? state : undefined
  })

  const choices = createMemo(() => {
    const items = new Map(props.models.map((model) => [chatModelAgent(model), model]))

    for (const model of editor()?.draft.overrides ?? []) {
      if (!items.has(chatModelAgent(model)))
        items.set(chatModelAgent(model), { ...model, label: `${model.providerID} / ${model.modelID}` })
    }

    return Array.from(items.values()).toSorted((a, b) => a.label.localeCompare(b.label))
  })

  const groups = createMemo(() => {
    const items = new Map<string, string[]>()

    for (const item of editor()?.draft.overrides ?? []) {
      items.set(item.system, [...(items.get(item.system) ?? []), chatModelAgent(item)])
    }

    return Array.from(items, ([system, targets]) => ({ system, targets }))
  })

  const openPrompt = (targets: string[] = [], system = editor()?.draft.system ?? "") => {
    void dialog.push(() => (
      <ChatPromptDialog
        models={choices()}
        targets={targets}
        system={system}
        onApply={(selected, text) => {
          const state = editor()

          if (!state || state.status === "saving") return

          const overrides = new Map(
            (state.draft.overrides ?? [])
              .filter((item) => !targets.includes(chatModelAgent(item)))
              .map((item) => [chatModelAgent(item), item]),
          )

          for (const model of choices()) {
            if (selected.includes(chatModelAgent(model)))
              overrides.set(chatModelAgent(model), {
                providerID: model.providerID,
                modelID: model.modelID,
                system: text,
              })
          }

          dispatch({
            type: "edit",
            draft: { ...state.draft, overrides: overrides.size ? Array.from(overrides.values()) : undefined },
          })
        }}
      />
    ))
  }

  const reset = () => {
    const state = editor()

    if (state) dispatch({ type: "edit", draft: state.configuration.defaults })
  }

  onMount(() => {
    const load = platform.getChatModeSettings

    if (!load) return dispatch({ type: "failed" })
    void load().then(
      (configuration) => dispatch({ type: "loaded", configuration }),
      () => dispatch({ type: "failed" }),
    )
  })
  onCleanup(() => dispatch({ type: "dispose" }))

  const save = () => {
    const state = store.value
    const write = platform.saveChatModeSettings

    if (state.status !== "ready" || !validChatModeDraft(state.draft) || !write) return
    dispatch({ type: "save" })
    void write(state.draft).then(
      () => dispatch({ type: "saved" }),
      () => dispatch({ type: "failed" }),
    )
  }

  const toggleTool = (draft: ChatModeSettings, tool: string, checked: boolean) =>
    dispatch({
      type: "edit",
      draft: { ...draft, tools: checked ? [...draft.tools, tool] : draft.tools.filter((item) => item !== tool) },
    })

  return (
    <div class="chat-mode-settings">
      <header class="chat-mode-header">
        <h2 class="settings-tab-title">{language.t("settings.chatMode.title")}</h2>
        <p>{language.t("settings.chatMode.description")}</p>
      </header>
      <div class="chat-mode-body">
        <Show when={store.value.status === "loading"}>
          <p role="status" class="flex items-center gap-2">
            <Loader />
            {language.t("common.loading")}
          </p>
        </Show>
        <Show when={store.value.status === "failed"}>
          <p role="alert">{language.t("settings.chatMode.loadError")}</p>
        </Show>
        <Show when={editor()}>
          {(state) => (
            <>
              <section class="chat-mode-section">
                <label class="chat-mode-prompt">
                  <span class="settings-section-title">{language.t("settings.chatMode.commonPrompt")}</span>
                  <textarea
                    value={state().draft.system}
                    disabled={state().status === "saving"}
                    onInput={(event) =>
                      dispatch({ type: "edit", draft: { ...state().draft, system: event.currentTarget.value } })
                    }
                  />
                </label>
                <p class="chat-mode-caption">{language.t("settings.chatMode.allHint")}</p>
              </section>
              <section class="chat-mode-section">
                <h3 class="settings-section-title">{language.t("settings.chatMode.exceptions")}</h3>
                <Show
                  when={groups().length}
                  fallback={<p class="chat-mode-caption">{language.t("settings.chatMode.noExceptions")}</p>}
                >
                  <SettingsList>
                    <For each={groups()}>
                      {(group) => (
                        <button
                          type="button"
                          class="chat-mode-exception"
                          disabled={state().status === "saving"}
                          onClick={() => openPrompt(group.targets, group.system)}
                        >
                          <span>
                            <span class="chat-mode-exception-models">
                              {group.targets
                                .map((id) => choices().find((item) => chatModelAgent(item) === id)?.label ?? id)
                                .join(", ")}
                            </span>
                            <span class="chat-mode-caption">{group.system.slice(0, 100)}</span>
                          </span>
                          <span>{language.t("common.edit")} ›</span>
                        </button>
                      )}
                    </For>
                  </SettingsList>
                </Show>
                <div>
                  <Button
                    variant="outline"
                    disabled={!choices().length || state().status === "saving"}
                    onClick={() => openPrompt()}
                  >
                    {language.t("settings.chatMode.addException")}
                  </Button>
                </div>
              </section>
              <section class="chat-mode-section">
                <h3 class="settings-section-title">{language.t("settings.chatMode.tools")}</h3>
                <p class="chat-mode-caption">{language.t("settings.chatMode.toolsDescription")}</p>
                <SettingsList>
                  <div class="chat-mode-tool-grid">
                    <For each={Array.from(new Set([...tools, ...state().draft.tools])).toSorted()}>
                      {(tool) => (
                        <div class="chat-mode-tool-row">
                          <code>{tool}</code>
                          <Switch
                            hideLabel
                            checked={state().draft.tools.includes(tool)}
                            disabled={state().status === "saving"}
                            onChange={(checked) => toggleTool(state().draft, tool, checked)}
                          >
                            {tool}
                          </Switch>
                        </div>
                      )}
                    </For>
                  </div>
                </SettingsList>
              </section>
              <div class="chat-mode-actions">
                <Button
                  variant="contrast"
                  disabled={state().status === "saving" || !validChatModeDraft(state().draft)}
                  onClick={save}
                >
                  {language.t("common.save")}
                </Button>
                <Button variant="ghost" disabled={state().status === "saving"} onClick={reset}>
                  {language.t("settings.chatMode.reset")}
                </Button>
              </div>
              <Show when={store.value.status === "ready" && store.value.notice === "saved"}>
                <p role="status" class="chat-mode-caption">
                  {language.t("settings.chatMode.saved")}
                </p>
              </Show>
              <Show when={store.value.status === "ready" && store.value.notice === "error"}>
                <p role="alert">{language.t("settings.chatMode.saveError")}</p>
              </Show>
            </>
          )}
        </Show>
      </div>
    </div>
  )
}
