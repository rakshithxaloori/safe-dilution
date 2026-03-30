# SAFE Dilution Simulator

Static browser app for modeling how priced bridge rounds, SAFEs, option-pool top-ups, and a new lead check change ownership through a Series A.

## What It Does

- Starts from a simple cap table: founders, employee grants, unissued option pool, and optional existing priced investors.
- Models pre-Series A instruments as a mix of priced rounds and SAFEs.
- Converts SAFEs in the priced round using the cheaper of:
  - the SAFE cap price
  - the discounted round price, when a discount is present
- Tops up the unissued option pool before new money to hit a target post-close reserve.
- Shows current, pre-Series A, and post-Series A ownership in a waterfall table.
- Flags dilution issues when founder, existing investor, or new investor ownership falls below configurable thresholds.
- Includes three presets:
  - `Founder Over-Diluted`
  - `Earlier Investors Squeezed`
  - `Balanced Raise`

## Product Notes

- Scenario state is stored in the URL hash, so each scenario can be shared as a link.
- `Copy Link` copies the current scenario URL.
- `Clone` turns a preset into a custom editable scenario.
- `Reset` restores the active preset.
- Tests live in a separate browser page at `tests.html`.

## Modeling Assumptions

- Priced bridge rounds issue shares immediately and become part of the cap table before the Series A.
- Open SAFEs do not issue shares until the modeled priced round.
- SAFE conversion uses the lower of the cap-based price and the round-based price path.
- The option pool is resized before the new-money shares are issued.
- Warnings are designed as planning guardrails, not legal or accounting advice.

## Run Locally

No build step or package install is required. Serve the repo as static files:

```bash
python3 -m http.server 4173
```

Then open:

- `http://127.0.0.1:4173/index.html`
- `http://127.0.0.1:4173/tests.html`

Using a local HTTP server is recommended over opening files directly because the app uses ES modules and browser APIs such as the clipboard.

## Test Harness

`tests.html` imports the calculator directly in the browser and checks:

- preset cap tables sum to 100%
- priced-only dilution math
- SAFE cap/discount behavior
- option-pool top-up monotonicity
- warning behavior for stressed vs. balanced cases

## Project Layout

```text
index.html         Main simulator shell
tests.html         Browser self-test harness
styles.css         App and test page styling
src/app.js         UI rendering and interactions
src/calculator.js  Dilution and SAFE conversion math
src/state.js       Scenario normalization and URL-hash serialization
src/presets.js     Built-in example scenarios
src/tests.js       Browser-side test cases
```
