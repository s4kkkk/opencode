import { mkdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"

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
