#let ink = rgb("#161616")
#let muted = rgb("#4a4a4a")
#let rule-color = rgb("#b8b8b8")
#let accent = rgb("#2b3a4a")

#set document(
  title: "Omar Maher Hamdan — CV",
  author: "Omar Maher Hamdan",
)

#set page(
  paper: "a4",
  margin: (x: 15mm, y: 15mm),
)

#set text(
  font: ("Carlito", "Liberation Sans", "Noto Sans"),
  size: 10.1pt,
  fill: ink,
  lang: "en",
)

#set par(
  leading: 0.62em,
  spacing: 0.55em,
  justify: false,
)

#set list(
  indent: 0.25em,
  body-indent: 0.5em,
  spacing: 0.48em,
  marker: [•],
)

#show link: it => text(fill: accent, it)

#let section(title) = {
  v(1.25em)
  block(
    width: 100%,
    below: 0.65em,
    inset: (bottom: 3pt),
    stroke: (bottom: 0.7pt + rule-color),
    text(
      size: 9.6pt,
      weight: "bold",
      tracking: 0.09em,
      fill: accent,
      upper(title),
    ),
  )
}

#let entry-header(lhs, rhs) = grid(
  columns: (1fr, auto),
  gutter: 12pt,
  align: (left + bottom, right + bottom),
  lhs,
  rhs,
)

// Header (No phone number; contact email on CV PDF only)
#align(center)[
  #text(size: 21pt, weight: "bold", tracking: 0.05em)[OMAR MAHER HAMDAN]
  #v(0.22em)
  #text(size: 10.8pt, weight: "bold", fill: muted)[
    Computer Engineering Student · American University of Sharjah
  ]
  #v(0.18em)
  #text(size: 10pt, style: "italic", fill: ink)[
    Seeking 8-Week Summer 2027 Engineering Internship (COE 497)
  ]
  #v(0.2em)
  #text(size: 9.6pt, fill: muted)[
    Dubai, UAE
    #h(0.45em)·#h(0.45em)
    #link("mailto:omarmaherh@tutamail.com")[omarmaherh\@tutamail.com]
    #h(0.45em)·#h(0.45em)
    #link("https://github.com/NoodleSoce")[github.com/NoodleSoce]
    #h(0.45em)·#h(0.45em)
    #link("https://portfolio.omarmaherh.workers.dev")[portfolio.omarmaherh.workers.dev]
  ]
]

#v(0.35em)

// Education
#section("Education")
#entry-header(
  text(weight: "bold", size: 10.6pt)[American University of Sharjah (AUS)],
  text(size: 9.6pt, fill: muted)[Sharjah, UAE],
)
#v(0.16em)
#entry-header(
  [#emph[B.S. in Computer Engineering] · #strong[GPA: 3.28/4.00]],
  text(size: 9.6pt, fill: muted)[Expected May 2028],
)
#v(0.45em)
#text(size: 9.15pt)[
  #strong[Completed Coursework:] Digital Systems (COE 221), Microcontrollers (COE 241), Computer Networks I (COE 371), Circuits & Electronics (ELE 211/241/340), Data Structures & Algorithms (CMP 305), Linear Algebra (MTH 221), Probability & Statistics (NGN 211)
]
#v(0.24em)
#text(size: 9.15pt)[
  #strong[Next Semester (Upcoming):] Computer Architecture (COE 341), Operating Systems (CMP 310), Signal Processing and Communications (ELE 320)
]

// Projects
#section("Projects")

#entry-header(
  [#strong(text(size: 10.5pt)[Indoor Environmental Monitoring Unit]) #h(0.35em) #emph(text(size: 9.2pt, fill: muted)[(Embedded C · STM32L476RG · Proteus · Rust/WASM)])],
  text(size: 9.5pt, style: "italic", fill: muted)[Fall 2026],
)
#v(0.3em)
- Register-level bare-metal Embedded C firmware targeting STM32L476RG (ARM Cortex-M4), simulated in Proteus (via STM32F401VE compat layer).
- 12-bit sequential ADC reading temperature (TC1047A), ambient light (APDS-9002), and relative humidity (HIH-5030), paired with 3 active-low GPIO push buttons (PC11–PC13) for power and 2-bit mode selection.
- Live readings on a 4-bit 16×2 character LCD with 4 status/alert LEDs and a transistor-driven piezo buzzer alarm; hand-ported behavioral logic to a no\_std Rust-WASM browser simulator.

#v(0.95em)
#entry-header(
  [#strong(text(size: 10.5pt)[Self-Hosted Debian Home Server]) #h(0.35em) #emph(text(size: 9.2pt, fill: muted)[(Debian 13.8 · Rootless Podman · systemd Quadlets · NetBird · Caddy)])],
  text(size: 9.5pt, style: "italic", fill: muted)[In Progress],
)
#v(0.3em)
- Repurposing an HP EliteBook (i5-8265U, 16 GB RAM, 512 GB SSD) into a headless Debian 13.8 server with full-disk LUKS encryption, native systemd core services, and rootless Podman Quadlets.
- Private-only topology with zero open router ports: NetBird mesh VPN (Tailscale backup), AdGuard Home split DNS, and Caddy reverse proxy with Authelia `forward_auth` SSO and 2FA.
- Quadlet plan: Forgejo (private Git mirror), Beszel, Uptime Kuma, and ntfy alerts with off-box restic backups; planned Raspberry Pi 5 (16 GB) for Prometheus, Grafana, Loki, and a hardware bench.

#v(0.95em)
#entry-header(
  [#strong(text(size: 10.5pt)[3D-Printed Autonomous Robot Car]) #h(0.35em) #emph(text(size: 9.2pt, fill: muted)[(Arduino C/C++ · FreeCAD · 3D Printing · Brushless Drivetrain)])],
  text(size: 9.5pt, style: "italic", fill: muted)[Fall 2024],
)
#v(0.3em)
- Led a 5-person team to 2nd overall out of 700+ students in the AUS NGN110 EcoVelocity competition, finishing the \~13.14 m hairpin track in an estimated \~4.5–5.5 s (stopwatch/video estimate; official time unpublished), roughly half or less of 1st-place time, while losing 1st on the time-vs-weight ratio due to a 4200 mAh 3S LiPo (\~850 g total).
- Modified roughly half of the open-source Carduino II CAD models in FreeCAD and printed custom PLA+ chassis wings, bearing-seated wheel hubs, and a 2:1 herringbone rear gear.
- Integrated an A2212 1000KV brushless motor, MG90S metal-gear steering servo, and hand-soldered perfboard harness (swapping from a damaged Arduino Nano to an ELEGOO UNO R3 pre-race) running open-loop timed path control in #box[Arduino C/C++.]

// Technical Skills
#section("Technical Skills")
#grid(
  columns: (auto, 1fr),
  column-gutter: 14pt,
  row-gutter: 0.62em,
  align: (left + top, left + top),
  strong[Languages:], [C, C++, Python, TypeScript, ARM Assembly, Bash, MATLAB],
  strong[Hardware & Systems:], [STM32, Linux, Podman, Git, Astro],
  strong[Data & Libraries:], [SQLite, NumPy, Pandas],
  strong[Coursework & Familiar:], [React, PostgreSQL, KiCad, Docker],
)

// Honors & Competitions
#section("Honors & Competitions")
- #strong[Academic Distinction Scholarship] — American University of Sharjah
- #strong[Two-Time National 1st Place] — UAE iCodeJr Code Battle (Grades 11 & 12)
- #strong[2nd Overall (out of 700+ students)] — 22nd AUS NGN110 EcoVelocity Arduino Car Challenge (Fall 2024)
