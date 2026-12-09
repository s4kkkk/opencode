import { chatModelAgent } from "@opencode/gui-plugins/projectless"

export function resolveChatAgent<T extends { name: string }>(
  items: readonly T[],
  model?: { providerID: string; modelID: string },
) {
  return (
    (model ? items.find((item) => item.name === chatModelAgent(model)) : undefined) ??
    items.find((item) => item.name === "opencode-desktop-chat")
  )
}

export function hasCustomAgent(items: Array<{ native?: boolean }>) {
  return items.some((item) => item.native === false)
}

export function resolveAgent<T extends { name: string }>(items: T[], name?: string) {
  return items.find((item) => item.name === name) ?? items.find((item) => item.name === "build") ?? items[0]
}
