// Each glyph fits a 4×7 grid. 1 is the counter shadow, and 2 and 3 are the two levels of ink.
const glyphs = [
  ["....", "2..2", "2112", "2222", "...2", "2222", "...."], // y
  ["....", "2222", "...2", "2222", "2112", "2222", "...."], // a
  [".333", ".3..", "333.", ".3..", ".3..", ".3..", "...."], // f
  ["....", "3333", "3..3", "3113", "3113", "3333", "...."], // o
] as const

export const WORDMARK_WIDTH = 114

export const WORDMARK_HEIGHT = 42

export const WORDMARK_PIN = { column: 35, row: 3 }

export const wordmarkPins = glyphs[0].flatMap((_, row) => {
  const line = glyphs.map((glyph) => glyph[row]).join(".")
  const doubled = Array.from(line, (pixel) => pixel.repeat(2)).join("")

  return [doubled, doubled]
})

export const wordmarkLetters = glyphs.map((glyph, index) => {
  const pixels = (ink: string) =>
    glyph
      .flatMap((row, y) =>
        Array.from(row, (pixel, x) => (pixel === ink ? `M${index * 30 + x * 6} ${y * 6}h6v6h-6Z` : "")),
      )
      .join("")

  const ink = index < 2 ? "2" : "3"

  return {
    cx: index * 30 + 12,
    weak: pixels("1"),
    stem: pixels(ink),
    fill: ink === "2" ? "var(--icon-base)" : "var(--icon-strong-base)",
  }
})
