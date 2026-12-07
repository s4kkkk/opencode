// Matches the agent installed in the managed workspace root by desktop.
export const PROJECTLESS_AGENT = "opencode-desktop-chat"

/** A picker destination, replaced with a real directory before opening a draft. */
export const PROJECTLESS = "opencode:no-project"

/** Recognizes our desktop-owned workspaces, including persisted sessions from earlier launches. */
export function isSessionDirectory(directory: string) {
  return /(?:^|[/\\])opencode-desktop-custom[/\\]session-workspaces[/\\][0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
    directory,
  )
}
