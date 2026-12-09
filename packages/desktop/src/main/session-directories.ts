import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { Schema } from "effect"
import { Config } from "@opencode/schema/config"
import { chatModelAgent } from "@opencode/gui-plugins/projectless"
import type { ChatModeSettings } from "@opencode/app/desktop"

const chatAgent = "opencode-desktop-chat"

const chatConfig = {
  default_agent: chatAgent,
  agents: {
    [chatAgent]: {
      mode: "primary",
      system:
        "Answer the user directly. Use web search when asked or when current information is needed. Cite the sources you use.",
      permissions: [
        { action: "*", resource: "*", effect: "deny" },
        { action: "websearch", resource: "*", effect: "allow" },
      ],
    },
  },
}

export const chatModeDefaults = {
  system: chatConfig.agents[chatAgent].system,
  tools: ["websearch"],
}

export class SessionDirectories {
  constructor(readonly root: string) {}

  async prepare() {
    // All managed directories, including existing chats, inherit the same config.
    await mkdir(this.root, { recursive: true })
    await writeFile(path.join(this.root, "opencode.json"), JSON.stringify(chatConfig, null, 2) + "\n", {
      flag: "wx",
    }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error
    })
  }

  async settings(): Promise<ChatModeSettings> {
    await this.prepare()

    const config = Schema.decodeUnknownSync(Config.Info)(
      JSON.parse(await readFile(path.join(this.root, "opencode.json"), "utf8")),
    )

    const agent = config.agents?.[chatAgent]

    const overrides = Object.entries(config.agents ?? {}).flatMap(([id, value]) => {
      if (!id.startsWith(chatAgent + "-model-") || !value.model || !value.system) return []

      return [{ providerID: value.model.providerID, modelID: value.model.model, system: value.system }]
    })

    const settings = {
      system: agent?.system ?? chatModeDefaults.system,
      tools: (agent?.permissions ?? [])
        .filter((rule) => rule.effect === "allow" && rule.resource === "*")
        .map((rule) => rule.action),
    }

    return overrides.length ? { ...settings, overrides } : settings
  }

  async saveSettings(settings: ChatModeSettings) {
    if (!settings.system.trim()) throw new Error("The chat system prompt must not be empty")

    if (settings.tools.some((tool) => !/^[a-zA-Z0-9_.-]+$/.test(tool))) throw new Error("Invalid tool identifier")

    for (const item of settings.overrides ?? []) {
      if (!item.system.trim() || !item.providerID.trim() || !item.modelID.trim())
        throw new Error("Invalid model prompt")
    }

    await this.prepare()
    const file = path.join(this.root, "opencode.json")

    const document = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Unknown))(
      JSON.parse(await readFile(file, "utf8")),
    )

    const config = Schema.decodeUnknownSync(Config.Info)(document)

    const permissions = [
      { action: "*", resource: "*", effect: "deny" },
      ...Array.from(new Set(settings.tools)).map((action) => ({ action, resource: "*", effect: "allow" })),
    ]

    const agents = Object.fromEntries(
      Object.entries(config.agents ?? {}).filter(([id]) => !id.startsWith(chatAgent + "-model-")),
    )

    const overrides = Object.fromEntries(
      (settings.overrides ?? []).map((item) => [
        chatModelAgent(item),
        {
          mode: "primary",
          hidden: true,
          system: item.system,
          model: { providerID: item.providerID, model: item.modelID },
          permissions,
        },
      ]),
    )

    // Validate model references before replacing the saved configuration.
    Schema.decodeUnknownSync(Config.Info)({ agents: overrides })
    await writeFile(
      file + ".tmp",
      JSON.stringify(
        {
          ...document,
          default_agent: chatAgent,
          agents: {
            ...agents,
            ...overrides,
            [chatAgent]: {
              ...config.agents?.[chatAgent],
              mode: "primary",
              system: settings.system,
              permissions,
            },
          },
        },
        null,
        2,
      ) + "\n",
    )
    await rename(file + ".tmp", file)
  }

  async create(id: string) {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
      throw new Error("Invalid session directory identifier")
    await this.prepare()
    const directory = path.join(this.root, id)
    await mkdir(directory, { recursive: true })

    return directory
  }

  async remove(directory: string) {
    if (path.dirname(directory) !== this.root) return

    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(path.basename(directory))) return
    await rm(directory, { recursive: true, force: true })
  }
}
