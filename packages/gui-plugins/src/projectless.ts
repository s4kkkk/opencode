export function chatModelAgent(model: { readonly providerID: string; readonly modelID: string }) {
  return "opencode-desktop-chat-model-" + encodeURIComponent(JSON.stringify([model.providerID, model.modelID]))
}

/** Recognizes our desktop-owned workspaces, including persisted sessions from earlier launches. */
export function isSessionDirectory(directory: string) {
  return /(?:^|[/\\])(?:yafo-desktop|opencode-desktop-custom)[/\\]session-workspaces[/\\][0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
    directory,
  )
}
