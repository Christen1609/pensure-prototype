# Pensure Prototype

Frontend design + interactive prototype for an AI-powered web-application vulnerability scanner.

A security engineer points Pensure at a target URL. A **scanner agent** runs OWASP ZAP, then a
**judge agent** triages every finding — scoring confidence, flagging likely false positives, and
drafting a suggested fix. This prototype is the dashboard they use to launch a scan and review results.

> **Status:** Hi-fi interactive prototype. All data is mocked in one isolated layer so it swaps to a
> real API later. Framework-agnostic markup + Tailwind, intended to port cleanly to Vue/Nuxt or Next.js.

---

## Run it

Open `Pensure Scanner.html` in a browser. No build step — React + Babel are loaded from CDN and the
`.jsx` files are transpiled in-browser.

Demo flow:
1. **Launcher** — a target URL is pre-filled. Press **Run scan** (or Enter).
2. Watch the two-agent **pipeline** stream its log (scanner → judge), then it lands on the dashboard.
3. **Dashboard** — browse the findings; click any row to open the detail panel.

Try-it shortcuts:
- Type a URL containing `fail`, `error`, or `unreachable` to see the **error** state.
- Clear the field or enter an invalid URL to see inline validation.

---

## Screens

### 1. Scan launcher
Target-URL input + **Run scan**, with four clear status states: **idle**, **running**
(agent pipeline + progress + streaming log), **complete** (auto-advances to the dashboard), and
**error** (with retry).

### 2. Findings dashboard (centerpiece)
- **Summary strip** — counts by severity; click a card to filter.
- **Sortable, filterable table** — color-coded severity badge, type, location, confidence, and a
  false-positive tag. Sort by severity / type / location / confidence.
- **Filters** — per-severity chips, free-text search, and a **Hide false positives** toggle.

### 3. Finding detail
Opens as a slide-over (configurable — see Tweaks). Contains:
- Evidence snippet (monospace)
- **Suggested fix** — the product's payoff, given the most visual weight (accent-framed, copyable)
- Source tool, confidence, and the judge's verdict
- **Raw scanner output** in a collapsible monospace code block
- Keyboard nav: `↑`/`↓` between findings, `Esc` to close.

---

## The data layer (swap point)

All "backend" access is isolated in **`data.jsx`** — this is the only file to change when wiring a
real API. Replace the two method bodies with `fetch()` calls to the FastAPI service; nothing else in
the app needs to change.

```js
const api = {
  async runScan(url) { /* POST /scan { url } */ },
  async getFindings() { /* GET /findings -> Finding[] */ },
};
```

### Finding shape
Matches the backend contract exactly:

| Field           | Type                                              | Notes                                  |
|-----------------|---------------------------------------------------|----------------------------------------|
| `severity`      | `"CRITICAL" \| "HIGH" \| "MEDIUM" \| "LOW" \| "INFO"` | drives all color-coding             |
| `type`          | `string`                                          | e.g. `"Cross-Site Scripting (XSS)"`    |
| `location`      | `string`                                          | URL / parameter where it was found     |
| `evidence`      | `string`                                          | short snippet showing why it flagged   |
| `confidence`    | `number` (0–1)                                    | judge's confidence score               |
| `false_positive`| `boolean`                                         | the judge's verdict                    |
| `suggested_fix` | `string`                                          | paragraph of remediation guidance      |
| `source_tool`   | `string`                                          | e.g. `"OWASP ZAP"`                     |
| `raw`           | `string`                                          | full original scanner output (collapsed by default) |

The prototype ships with 18 realistic sample findings against a demo e-commerce target
(`demo.fruitbox-shop.io`), covering SQLi, auth bypass, XSS, IDOR, SSRF, misconfig, missing headers,
and two judge-flagged false positives.

---

## Tweaks panel

Toggle the **Tweaks** panel (toolbar) to explore visual variations live:

| Control          | Options                          |
|------------------|----------------------------------|
| Badge style      | filled · outline · dot           |
| Confidence       | bar · percentage · ring          |
| Summary strip    | cards · inline                   |
| Finding detail   | slide-over · split · full-screen |
| UI accent        | indigo (default) · cyan · green · mono |

---

## Visual system

- **Theme:** dark by default, warm near-black surfaces (clinical-but-soft).
- **Severity color-coding**, consistent everywhere: critical = red, high = orange, medium = amber,
  low = blue, info = grey. Defined once as CSS custom properties (`--sev-*`) in `Pensure Scanner.html`.
- **Type:** Geist for UI, JetBrains Mono for code / evidence / raw output.
- **Accent:** electric indigo/violet (`--accent` / `--accent-2`), changeable via Tweaks.
- Calm and controlled — even a screen full of red reads organized and trustworthy.

To retheme, edit the CSS custom properties in the `<style>` block of `Pensure Scanner.html`.

---

## File map

| File                  | Role                                                            |
|-----------------------|-----------------------------------------------------------------|
| `Pensure Scanner.html`| Shell: design tokens, fonts, script wiring                      |
| `data.jsx`            | **Isolated data layer** — mock API + sample findings (swap point) |
| `ui.jsx`              | Shared primitives: icons, logo, severity badge, confidence meter |
| `launcher.jsx`        | Scan launcher + running pipeline view                           |
| `dashboard.jsx`       | Summary strip + sortable/filterable findings table              |
| `detail.jsx`          | Finding detail overlay (slide-over / split / full-screen)       |
| `app.jsx`             | Root: screen state machine, Tweaks wiring, detail navigation    |
| `tweaks-panel.jsx`    | Tweaks panel shell + form controls                              |

---

## Porting notes

- Components are self-contained and styled with Tailwind utility classes — no framework-specific
  patterns, so they map cleanly onto Vue SFCs or React/TSX components.
- Severity tokens, accent, and surfaces are CSS custom properties; keep them as design tokens in the
  real app.
- Keep `data.jsx` as the single seam between UI and API.
