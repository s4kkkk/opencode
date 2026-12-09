import { createStore } from "solid-js/store"
import { PlatformProvider, type Platform, type ChatModeSettings } from "@/runtime/platform/platform"
import { SettingsChatMode } from "./chat-mode"
import "../settings.css"

export default { title: "App/Settings/Chat mode", id: "settings-chat-mode" }

function Preview() {
  const defaults = { system: "Default chat instructions", tools: ["websearch"] }

  const [saved, setSaved] = createStore<{ value: ChatModeSettings }>({
    value: { ...defaults, tools: [...defaults.tools] },
  })

  const platform: Platform = {
    platform: "web",
    openExternal() {},
    restart: async () => {},
    notify: async () => {},
    getChatModeSettings: async () => ({ current: saved.value, defaults }),
    saveChatModeSettings: async (value) => {
      setSaved("value", { ...value, tools: [...value.tools], overrides: value.overrides?.map((item) => ({ ...item })) })
    },
  }

  return (
    <PlatformProvider value={platform}>
      <div class="max-w-[800px] mx-auto">
        <SettingsChatMode
          active
          models={[
            { providerID: "openai", modelID: "gpt-6.2", label: "OpenAI / GPT-6.2" },
            { providerID: "anthropic", modelID: "claude-sonnet", label: "Anthropic / Claude Sonnet" },
            { providerID: "gateway", modelID: "gpt-6.2", label: "Gateway / GPT-6.2" },
          ]}
        />
      </div>
      <output aria-label="Saved chat settings" hidden>
        {JSON.stringify(saved.value)}
      </output>
    </PlatformProvider>
  )
}

export const Editor = { render: () => <Preview /> }
