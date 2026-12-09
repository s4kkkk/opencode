import { app } from "electron"
import path from "node:path"
import { chatModeDefaults, SessionDirectories } from "../session-directories"
import { Effect } from "effect"
import { FileRpcs } from "../../shared/ipc-rpc"
import { DesktopFiles, openExternalURL } from "../files"
import { IpcPortHandoff } from "../ipc-transport"
import { sender } from "./context"

export const fileHandlers = FileRpcs.toLayer(
  Effect.gen(function* () {
    const files = yield* DesktopFiles.Service
    const handoff = yield* IpcPortHandoff

    const directories = new SessionDirectories(path.join(app.getPath("appData"), "yafo-desktop", "session-workspaces"))

    const legacyDirectories = new SessionDirectories(
      path.join(app.getPath("appData"), "opencode-desktop-custom", "session-workspaces"),
    )

    yield* Effect.tryPromise(() => directories.prepare()).pipe(
      Effect.catch((error) => Effect.logWarning("Could not prepare chat configuration", error)),
    )

    return FileRpcs.of({
      FilesGetChatModeSettings: () =>
        Effect.tryPromise({
          try: async () => ({ current: await directories.settings(), defaults: chatModeDefaults }),
          catch: String,
        }),
      FilesSaveChatModeSettings: ({ settings }) =>
        Effect.tryPromise({
          try: async () => {
            await directories.saveSettings(settings)
            // Existing chats keep their old directories, so update their inherited configuration too.
            await legacyDirectories.saveSettings(settings)
          },
          catch: String,
        }),
      FilesCreateSessionDirectory: ({ id }) => Effect.tryPromise(() => directories.create(id)).pipe(Effect.orDie),
      FilesRemoveSessionDirectory: ({ directory }) =>
        Effect.tryPromise(async () => {
          await directories.remove(directory)
          await legacyDirectories.remove(directory)
        }).pipe(Effect.orDie),
      FilesOpenDirectoryPicker: ({ options }) => files.openDirectoryPicker(options),
      FilesOpenFilePicker: ({ options }, context) =>
        files
          .openFilePicker(
            sender(handoff, context).id,
            options ? { ...options, extensions: options.extensions && [...options.extensions] } : undefined,
          )
          .pipe(Effect.orDie),
      FilesReadPickedFile: ({ token, path }, context) =>
        files.readPickedFile(sender(handoff, context).id, token, path).pipe(
          Effect.map((buffer) => new Uint8Array(buffer)),
          Effect.orDie,
        ),
      FilesReleasePickedFiles: ({ token }, context) =>
        Effect.sync(() => files.releasePickedFiles(sender(handoff, context).id, token)),
      FilesSaveFile: ({ options, content }) => files.saveFile(options, content).pipe(Effect.orDie),
      FilesOpenExternal: ({ url }) => openExternalURL(url).pipe(Effect.asVoid),
      FilesOpenBrowser: ({ url }) => (/^https?:/i.test(url) ? openExternalURL(url) : Effect.succeed(false)),
      FilesOpenPath: ({ path, application }) =>
        files.openPath(path, application).pipe(
          Effect.map((result) => result ?? null),
          Effect.orDie,
        ),
      FilesRevealPath: ({ path }) => files.revealPath(path),
      FilesStartDrag: ({ path }, context) => files.startDrag(sender(handoff, context), path),
      FilesReadClipboardImage: () => files.readClipboardImage(),
      FilesWriteClipboardText: ({ text }) => files.writeClipboardText(text),
    })
  }),
)
