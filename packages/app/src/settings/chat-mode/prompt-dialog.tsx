import { Button } from "@opencode/ui/button"
import { Switch } from "@opencode/ui/switch"
import { Dialog, DialogBody, DialogHeader, DialogTitleGroup, DialogFooter } from "@opencode/ui/dialog"
import { useDialog } from "@opencode/ui/context/dialog"
import { For, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import { chatModelAgent } from "@opencode/gui-plugins/projectless"
import { useLanguage } from "@/runtime/i18n/language"

export function ChatPromptDialog(props: {
  models: readonly { providerID: string; modelID: string; label: string }[]
  targets: readonly string[]
  system: string
  onApply: (targets: string[], system: string) => void
}) {
  const dialog = useDialog()
  const language = useLanguage()
  const [store, setStore] = createStore({ targets: [...props.targets], system: props.system, query: "" })

  const visible = createMemo(() =>
    props.models.filter((model) =>
      `${model.label} ${model.modelID}`.toLocaleLowerCase().includes(store.query.toLocaleLowerCase()),
    ),
  )

  const apply = () => {
    props.onApply([...store.targets], store.system)
    dialog.close()
  }

  return (
    <Dialog size="large" class="chat-prompt-dialog">
      <DialogHeader>
        <DialogTitleGroup
          title={language.t("settings.chatMode.exceptions")}
          description={language.t("settings.chatMode.dialogHint")}
        />
      </DialogHeader>
      <DialogBody>
        <div class="chat-mode-model-options">
          <input
            type="search"
            aria-label={language.t("settings.chatMode.findModels")}
            placeholder={language.t("settings.chatMode.findModels")}
            value={store.query}
            onInput={(event) => setStore("query", event.currentTarget.value)}
          />
          <div class="chat-mode-dialog-models">
            <For each={visible()}>
              {(model) => (
                <div class="chat-mode-model-row">
                  <span>{model.label}</span>
                  <Switch
                    hideLabel
                    checked={store.targets.includes(chatModelAgent(model))}
                    onChange={(checked) =>
                      setStore(
                        "targets",
                        checked
                          ? [...store.targets, chatModelAgent(model)]
                          : store.targets.filter((id) => id !== chatModelAgent(model)),
                      )
                    }
                  >
                    {model.label}
                  </Switch>
                </div>
              )}
            </For>
          </div>
        </div>
        <label class="chat-mode-prompt">
          <span>{language.t("settings.chatMode.prompt")}</span>
          <textarea value={store.system} onInput={(event) => setStore("system", event.currentTarget.value)} />
        </label>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" onClick={() => dialog.close()}>
          {language.t("common.cancel")}
        </Button>
        <Button
          variant="contrast"
          disabled={!store.system.trim() || (!store.targets.length && !props.targets.length)}
          onClick={apply}
        >
          {language.t("settings.chatMode.apply")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
