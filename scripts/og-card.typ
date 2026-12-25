#let cards = json(bytes(sys.inputs.cards))

#let bg-canvas = oklch(96.5%, 0.007, 85deg)
#let bg-elevated = oklch(98.5%, 0.004, 85deg)
#let border-subtle = oklch(84%, 0.01, 82deg)
#let border-strong = oklch(55%, 0.012, 80deg)
#let grid-line = color.mix((border-subtle, 45%), (bg-canvas, 55%), space: oklab)
#let text-primary = oklch(18%, 0.008, 75deg)
#let text-secondary = oklch(38%, 0.01, 78deg)
#let text-muted = oklch(49%, 0.01, 80deg)

#let sans-font = "IBM Plex Sans"
#let mono-font = "IBM Plex Mono"

#let page-w = 600pt
#let page-h = 315pt
#let grid-step = 15pt

#let draw-grid() = {
  let x = grid-step
  while x < page-w {
    place(dx: x, dy: 0pt, line(end: (0pt, page-h), stroke: 0.4pt + grid-line))
    x += grid-step
  }
  let y = grid-step
  while y < page-h {
    place(dx: 0pt, dy: y, line(end: (page-w, 0pt), stroke: 0.4pt + grid-line))
    y += grid-step
  }
}

#let corner-mark(dx, dy) = place(
  dx: dx,
  dy: dy,
  text(font: mono-font, size: 7.5pt, weight: "regular", fill: border-strong)[+],
)

#for card in cards [
  #let accent-primary = oklch(card.accent.lLight * 100%, card.accent.cLight, card.accent.hue * 1deg)
  #let accent-text = oklch(
    card.accent.textLLight * 100%,
    card.accent.textCLight,
    card.accent.hue * 1deg,
  )
  #let accent-subtle = color.mix((accent-primary, 12%), (bg-elevated, 88%), space: oklab)

  #page(width: page-w, height: page-h, margin: 0pt, fill: bg-canvas)[
    #set text(font: sans-font, fill: text-primary, lang: "en")
    #draw-grid()

    // Outer architectural card frame
    #place(dx: 24pt, dy: 24pt)[
      #rect(
        width: 552pt,
        height: 267pt,
        radius: 4pt,
        fill: bg-elevated,
        stroke: 0.8pt + border-strong,
        inset: 0pt,
      )[
        // Corner registration marks
        #corner-mark(9.5pt, 7pt)
        #corner-mark(537.5pt, 7pt)
        #corner-mark(9.5pt, 250.5pt)
        #corner-mark(537.5pt, 250.5pt)

        // Inner content grid
        #pad(x: 32pt, y: 26pt)[
          #grid(
            rows: (auto, 1fr, auto),
            row-gutter: 0pt,
            // Header strip
            block(
              width: 100%,
              inset: (bottom: 14pt),
              stroke: (bottom: 0.6pt + border-subtle),
            )[
              #grid(
                columns: (1fr, auto),
                align: (left + horizon, right + horizon),
                gutter: 12pt,
                stack(
                  dir: ltr,
                  spacing: 7pt,
                  box(
                    width: 15pt,
                    height: 15pt,
                    radius: 1.5pt,
                    stroke: 0.65pt + border-strong,
                    fill: bg-canvas,
                    align(center + horizon)[
                      #text(font: mono-font, size: 7.5pt, fill: text-primary)[+]
                    ],
                  ),
                  align(horizon)[
                    #text(
                      font: mono-font,
                      size: 8.2pt,
                      weight: "semibold",
                      tracking: 0.08em,
                      fill: accent-text,
                      card.eyebrow,
                    )
                  ],
                ),
                box(
                  radius: 1.5pt,
                  fill: accent-subtle,
                  stroke: 0.65pt + accent-primary,
                  inset: (x: 8.5pt, y: 4.5pt),
                )[
                  #text(
                    font: mono-font,
                    size: 7.6pt,
                    weight: "medium",
                    tracking: 0.08em,
                    fill: text-primary,
                    card.badge,
                  )
                ],
              )
            ],
            // Body block
            align(left + horizon)[
              #stack(
                dir: ttb,
                spacing: 0pt,
                block(width: 480pt)[
                  #set par(leading: 0.45em, spacing: 0pt)
                  #text(
                    font: sans-font,
                    size: card.titleSize * 1pt,
                    weight: "bold",
                    tracking: -0.02em,
                    fill: text-primary,
                    card.title,
                  )
                ],
                v(11pt),
                rect(width: 44pt, height: 2.4pt, radius: 0.5pt, fill: accent-primary),
                v(13pt),
                block(width: 468pt)[
                  #set par(leading: 0.62em, spacing: 0pt)
                  #text(
                    font: sans-font,
                    size: 12.2pt,
                    weight: "regular",
                    fill: text-secondary,
                    card.description,
                  )
                ],
              )
            ],
            // Footer strip
            block(
              width: 100%,
              inset: (top: 12pt),
              stroke: (top: 0.6pt + border-subtle),
            )[
              #grid(
                columns: (1fr, auto),
                align: (left + horizon, right + horizon),
                gutter: 12pt,
                text(
                  font: mono-font,
                  size: 7.6pt,
                  weight: "regular",
                  fill: text-muted,
                  card.footerLeft,
                ),
                text(
                  font: mono-font,
                  size: 7.6pt,
                  weight: "semibold",
                  fill: text-primary,
                  card.footerRight,
                ),
              )
            ],
          )
        ]
      ]
    ]
  ]
]
