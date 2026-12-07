import { app } from "electron"
import type { Channel } from "./identity"

const raw = import.meta.env.OPENCODE_CHANNEL

export const CHANNEL: Channel = raw === "local" || raw === "dev" || raw === "beta" || raw === "prod" ? raw : "dev"

export const VERSION = app.isPackaged ? app.getVersion() : (process.env.OPENCODE_VERSION ?? app.getVersion())

export const APP_NAME = "OpenCode Custom"

export const APP_ID = "ai.opencode.desktop.custom"

export const APP_USER_MODEL_ID = APP_ID
