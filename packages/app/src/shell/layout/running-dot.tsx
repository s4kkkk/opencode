import { useLanguage } from "@/runtime/i18n/language"

export function RunningDot() {
  const language = useLanguage()

  return (
    <span
      role="img"
      aria-label={language.t("navigation.status.working")}
      class="size-[7px] shrink-0 rounded-full bg-v2-state-fg-info forced-colors:bg-[CanvasText]"
    />
  )
}
