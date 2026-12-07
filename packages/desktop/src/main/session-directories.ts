import { mkdir, rm } from "node:fs/promises"
import path from "node:path"

export class SessionDirectories {
  constructor(readonly root: string) {}

  async create(id: string) {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
      throw new Error("Invalid session directory identifier")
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
