import { createSignal, onCleanup } from "solid-js"
import { SessionMessage } from "@opencode/schema/session-message"
import { useServer } from "@/runtime/server/current"
import { useLanguage } from "@/runtime/i18n/language"
import { mediaHashFromUri } from "@/runtime/server/media"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"
import { transitionRegenerateFailed, type RegenerateFailedState } from "./regenerate-failed-machine"

export function createRegenerateFailed(input: {
  sessionID: () => string | undefined
  eligible: (messageID: string, admissionID?: string) => boolean
}) {
  const server = useServer()
  const language = useLanguage()
  const [state, setState] = createSignal<RegenerateFailedState>({ status: "ready" })
  const controller = new AbortController()

  const dispatch = (event: Parameters<typeof transitionRegenerateFailed>[1]) =>
    setState((state) => transitionRegenerateFailed(state, event))

  onCleanup(() => {
    dispatch({ type: "dispose" })
    controller.abort()
  })

  const available = (messageID: string) => {
    const current = state()

    return (
      input.eligible(messageID) &&
      (current.status === "ready" || (current.status === "sent" && current.target !== messageID))
    )
  }

  const send = async (messageID: string) => {
    const sessionID = input.sessionID()

    if (!sessionID || !available(messageID)) return
    dispatch({ type: "request", target: messageID })
    const api = server.ctx.sdk.api.session
    const id = SessionMessage.ID.create()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)])
    let staged = false

    try {
      // Fetch durable attachments before the revert can release their storage references.
      const message = await api.message.get({ sessionID, messageID }, { signal })

      if (message.type !== "user" || !input.eligible(messageID)) {
        dispatch({ type: "failure", target: messageID })

        return
      }

      const files = message.files?.map((file) => ({
        source: file.source,
        name: file.name,
        description: file.description,
        mention: file.mention,
        uri: mediaHashFromUri(file.data) ? file.data : `data:${file.mime};base64,${file.data}`,
      }))

      // Share the composer's admission queue: a new message cannot overtake the rewind and resend.
      await server.ctx.data.session.prompt({
        sessionID,
        id,
        text: message.text,
        files,
        agents: message.agents,
        skills: message.skills,
        metadata: message.metadata,
        prepare: async () => {
          if (!input.eligible(messageID, id)) throw new Error(language.t("session.failed.regenerateObsolete"))
          staged = true
          await api.revert.stage({ sessionID, messageID, files: false }, { signal })
        },
      })
      dispatch({ type: "success", target: messageID })
    } catch (cause) {
      if (staged) {
        // A lost POST acknowledgment may already have replaced the old turn. Clear only our own
        // still-staged boundary, never a newer revert made by the user.
        const current = await api.get({ sessionID }, { signal: AbortSignal.timeout(10000) }).catch(() => undefined)

        if (current?.revert?.messageID === messageID)
          await api.revert.clear({ sessionID }, { signal: AbortSignal.timeout(10000) }).catch(() => undefined)

        if (current && !current.revert) {
          const accepted = await api.message
            .get({ sessionID, messageID: id }, { signal: AbortSignal.timeout(10000) })
            .catch(() => undefined)

          if (accepted) {
            dispatch({ type: "success", target: messageID })

            return
          }
        }
      }

      if (state().status === "disposed") return
      dispatch({ type: "failure", target: messageID })
      showToast({
        title: language.t("session.failed.regenerateFailed"),
        description: errorMessage(cause, language.t("session.failed.regenerateFailed")),
      })
    }
  }

  return { available, send }
}
