import { expect, test } from "../../lab/playwright/test"

test("chat mode edits the prompt and tool permissions, then restores defaults", async ({ mount }) => {
  const editor = await mount("settings-chat-mode--editor")
  const prompt = editor.getByRole("textbox", { name: "Common prompt" })
  await expect(prompt).toHaveValue("Default chat instructions")
  await prompt.fill("Respond briefly in Russian")
  await editor
    .getByRole("switch", { name: "websearch", exact: true })
    .locator("..")
    .locator('[data-slot="switch-control"]')
    .click()
  await editor
    .getByRole("switch", { name: "read", exact: true })
    .locator("..")
    .locator('[data-slot="switch-control"]')
    .click()
  await editor.getByRole("button", { name: "Save", exact: true }).click()
  await expect(editor.getByRole("status")).toHaveText("Saved. Changes apply to subsequent chat requests.")
  await expect(editor.getByLabel("Saved chat settings")).toHaveText(
    JSON.stringify({ system: "Respond briefly in Russian", tools: ["read"] }),
  )
  await editor.getByRole("button", { name: "Restore defaults" }).click()
  await expect(prompt).toHaveValue("Default chat instructions")
  await expect(editor.getByRole("switch", { name: "websearch", exact: true })).toBeChecked()
  await expect(editor.getByRole("switch", { name: "read", exact: true })).not.toBeChecked()
  await editor.getByRole("button", { name: "Save", exact: true }).click()
  await expect(editor.getByLabel("Saved chat settings")).toHaveText(
    JSON.stringify({ system: "Default chat instructions", tools: ["websearch"] }),
  )
})

test("model prompts edit in a dialog without changing the common prompt", async ({ mount, page }) => {
  const editor = await mount("settings-chat-mode--editor", { globals: { theme: "dark" } })
  await editor.getByRole("button", { name: "Add a model prompt" }).click()
  const dialog = page.getByRole("dialog")

  for (const name of ["OpenAI / GPT-6.2", "Gateway / GPT-6.2"]) {
    await dialog
      .getByRole("switch", { name, exact: true })
      .locator("..")
      .locator('[data-slot="switch-control"]')
      .click()
  }

  await dialog.getByRole("textbox", { name: "System prompt", exact: true }).fill("GPT chat instructions")
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click()
  await expect(editor.getByText("All models use the common prompt.")).toBeVisible()
  await editor.getByRole("button", { name: "Add a model prompt" }).click()

  for (const name of ["OpenAI / GPT-6.2", "Gateway / GPT-6.2"]) {
    await dialog
      .getByRole("switch", { name, exact: true })
      .locator("..")
      .locator('[data-slot="switch-control"]')
      .click()
  }

  await dialog.getByRole("textbox", { name: "System prompt", exact: true }).fill("GPT chat instructions")
  await dialog.getByRole("button", { name: "Apply", exact: true }).click()
  await expect(editor.getByRole("textbox", { name: "Common prompt" })).toHaveValue("Default chat instructions")
  await editor.getByRole("button", { name: "Save", exact: true }).click()
  const saved = JSON.parse((await editor.getByLabel("Saved chat settings").textContent()) ?? "{}")
  expect(saved.overrides).toHaveLength(2)
  expect(saved.overrides.map((item: { system: string }) => item.system)).toEqual([
    "GPT chat instructions",
    "GPT chat instructions",
  ])
  await editor.locator(".chat-mode-exception").click()
  await expect(dialog.getByRole("textbox", { name: "System prompt", exact: true })).toHaveValue("GPT chat instructions")

  for (const name of ["OpenAI / GPT-6.2", "Gateway / GPT-6.2"]) {
    await dialog
      .getByRole("switch", { name, exact: true })
      .locator("..")
      .locator('[data-slot="switch-control"]')
      .click()
  }

  await dialog.getByRole("button", { name: "Apply", exact: true }).click()
  await expect(editor.getByText("All models use the common prompt.")).toBeVisible()
})
