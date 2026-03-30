import { calculateScenario } from "./calculator.js";
import { listPresetCards } from "./presets.js";
import {
  createInstrument,
  duplicateScenario,
  loadInitialScenario,
  makeScenarioFromPreset,
  serializeScenarioToHash,
} from "./state.js";

const presetCards = listPresetCards();
const moneyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const preciseMoneyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const compactMoneyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const shareFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});
const preciseShareFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

const initialScenario = loadInitialScenario(window.location.hash);

const appState = {
  scenario: initialScenario,
  activePresetId: initialScenario.presetId ?? "balanced-raise",
  pinnedControlCards: new Set(),
};

const elements = {
  presetStrip: document.querySelector("#preset-strip"),
  scenarioBadge: document.querySelector("#scenario-badge"),
  scenarioSummary: document.querySelector("#scenario-summary"),
  controlsRoot: document.querySelector("#controls-root"),
  statusRoot: document.querySelector("#status-root"),
  resultsRoot: document.querySelector("#results-root"),
  copyLink: document.querySelector("#copy-link"),
  duplicateScenario: document.querySelector("#duplicate-scenario"),
  resetScenario: document.querySelector("#reset-scenario"),
};

function formatMoney(value, compact = false) {
  const numericValue = Number(value || 0);
  if (compact) {
    return compactMoneyFormatter.format(numericValue);
  }

  if (Math.abs(numericValue) < 1000) {
    return preciseMoneyFormatter.format(numericValue);
  }

  return moneyFormatter.format(numericValue);
}

function formatPercent(value, digits = 1) {
  return `${Number(value || 0).toFixed(digits)}%`;
}

function formatFractionPercent(value, digits = 1) {
  return formatPercent(Number(value || 0) * 100, digits);
}

function formatShares(value) {
  const rounded = Math.abs(value) >= 1000 ? shareFormatter : preciseShareFormatter;
  return rounded.format(Number(value || 0));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getActivePreset() {
  return presetCards.find((preset) => preset.id === appState.activePresetId) ?? null;
}

function getScenarioDescriptor() {
  const activePreset = getActivePreset();
  if (appState.scenario.presetId && activePreset) {
    return `Preset | ${activePreset.name}`;
  }

  if (activePreset) {
    return `Custom | ${activePreset.name}`;
  }

  return "Custom";
}

function syncUrlHash() {
  const nextHash = serializeScenarioToHash(appState.scenario);
  const targetUrl = `${window.location.pathname}${window.location.search}#${nextHash}`;
  window.history.replaceState(null, "", targetUrl);
}

function markScenarioCustom() {
  appState.scenario.presetId = null;
}

function buildSyncKey(scope, field, instrumentId = "") {
  return `${scope}:${instrumentId}:${field}`;
}

function renderNumberField({
  scope,
  field,
  label,
  value,
  hint = "",
  step = "1",
  min = "0",
  instrumentId = "",
}) {
  return `
    <div class="field-row">
      <div class="field-copy">
        <label>${escapeHtml(label)}</label>
        ${hint ? `<small>${escapeHtml(hint)}</small>` : ""}
      </div>
      <input
        type="number"
        min="${min}"
        step="${step}"
        value="${escapeHtml(value)}"
        data-scope="${escapeHtml(scope)}"
        data-field="${escapeHtml(field)}"
        data-instrument-id="${escapeHtml(instrumentId)}"
        data-sync-key="${escapeHtml(buildSyncKey(scope, field, instrumentId))}"
      />
    </div>
  `;
}

function renderDualField({
  scope,
  field,
  label,
  value,
  hint = "",
  step = "1",
  min = "0",
  rangeMin = "0",
  rangeMax = "100",
  rangeStep = "1",
  instrumentId = "",
}) {
  const syncKey = buildSyncKey(scope, field, instrumentId);

  return `
    <div class="field-row">
      <div class="field-copy">
        <label>${escapeHtml(label)}</label>
        ${hint ? `<small>${escapeHtml(hint)}</small>` : ""}
      </div>
      <div class="split-row">
        <input
          type="number"
          min="${min}"
          step="${step}"
          value="${escapeHtml(value)}"
          data-scope="${escapeHtml(scope)}"
          data-field="${escapeHtml(field)}"
          data-instrument-id="${escapeHtml(instrumentId)}"
          data-sync-key="${escapeHtml(syncKey)}"
        />
        <input
          type="range"
          min="${rangeMin}"
          max="${rangeMax}"
          step="${rangeStep}"
          value="${escapeHtml(value)}"
          data-scope="${escapeHtml(scope)}"
          data-field="${escapeHtml(field)}"
          data-instrument-id="${escapeHtml(instrumentId)}"
          data-sync-key="${escapeHtml(syncKey)}"
        />
      </div>
    </div>
  `;
}

function isControlCardPinned(cardKey) {
  return appState.pinnedControlCards.has(cardKey);
}

function renderSummaryRows(rows) {
  return `
    <div class="control-summary-line">
      ${rows
        .map(
          (row) => `
            <span class="control-summary-chip">
              <span class="control-summary-label">${escapeHtml(row.label)}</span>
              <span class="control-summary-value">${escapeHtml(row.value)}</span>
            </span>
          `,
        )
        .join("")}
    </div>
  `;
}

function renderControlCard({
  cardKey,
  eyebrow,
  title,
  helperText = "",
  summaryRows = [],
  editorContent = "",
  className = "section-card",
  tagName = "section",
  titleTag = "h3",
}) {
  const isPinned = isControlCardPinned(cardKey);
  const titleMarkup = `<${titleTag}>${escapeHtml(title)}</${titleTag}>`;

  return `
    <${tagName}
      class="${className} control-card ${isPinned ? "is-pinned" : ""}"
      data-card-key="${escapeHtml(cardKey)}"
    >
      <div class="control-card-header">
        <div>
          <p class="eyebrow">${escapeHtml(eyebrow)}</p>
          ${titleMarkup}
        </div>
        <button
          class="button button-ghost control-toggle"
          type="button"
          data-action="toggle-control-card"
          data-card-key="${escapeHtml(cardKey)}"
        >
          ${isPinned ? "Done" : "Edit"}
        </button>
      </div>
      ${renderSummaryRows(summaryRows)}
      <div class="control-editor">
        ${helperText ? `<p class="helper-text control-helper">${escapeHtml(helperText)}</p>` : ""}
        ${editorContent}
      </div>
    </${tagName}>
  `;
}

function renderPresetStrip() {
  elements.presetStrip.innerHTML = presetCards
    .map((preset) => {
      const safeCount = preset.scenario.instruments.filter((item) => item.type === "safe").length;
      const pricedCount = preset.scenario.instruments.filter((item) => item.type === "priced").length;
      const isActive = preset.id === appState.activePresetId;

      return `
        <button
          class="preset-card ${isActive ? "is-active" : ""}"
          type="button"
          data-action="apply-preset"
          data-preset-id="${escapeHtml(preset.id)}"
        >
          <div>
            <p class="eyebrow">${escapeHtml(preset.tone)}</p>
            <h3>${escapeHtml(preset.name)}</h3>
          </div>
          <p class="muted-copy">${escapeHtml(preset.summary)}</p>
          <div class="preset-stats">
            <span class="pill">${safeCount} SAFE${safeCount === 1 ? "" : "s"}</span>
            <span class="pill">${pricedCount} priced</span>
            <span class="pill">${formatMoney(preset.scenario.seriesA.newMoneyAmount, true)} lead</span>
          </div>
        </button>
      `;
    })
    .join("");

  elements.scenarioBadge.textContent = getScenarioDescriptor();
}

function renderScenarioSummary(model) {
  const activePreset = getActivePreset();
  const totalSafeDollars = appState.scenario.instruments
    .filter((instrument) => instrument.type === "safe")
    .reduce((sum, instrument) => sum + instrument.cashInvested, 0);
  const totalBridgeDollars = appState.scenario.instruments
    .filter((instrument) => instrument.type === "priced")
    .reduce((sum, instrument) => sum + instrument.cashInvested, 0);

  elements.scenarioSummary.innerHTML = `
    <section class="summary-card fade-in">
      <div class="summary-banner">
        <div>
          <p class="eyebrow">${escapeHtml(getScenarioDescriptor())}</p>
          <h2>${escapeHtml(activePreset?.name ?? "Custom Scenario")}</h2>
          <p class="hero-text">${escapeHtml(activePreset?.summary ?? "Live model.")}</p>
        </div>
        <div class="chip-row">
          <span class="pill">Founder ${formatFractionPercent(model.headlineMetrics.founderPostOwnership)}</span>
          <span class="pill">SAFE ${formatFractionPercent(model.headlineMetrics.safePreSeriesAOwnership)}</span>
          <span class="pill">${escapeHtml(appState.scenario.seriesA.label)} ${formatFractionPercent(
            model.headlineMetrics.finalRoundOwnership,
          )}</span>
        </div>
      </div>
      <div class="metric-grid">
        <div class="metric">
          <span class="metric-label">Open SAFE $</span>
          <span class="metric-value">${formatMoney(totalSafeDollars, true)}</span>
          <span class="metric-copy">Converts in the priced round.</span>
        </div>
        <div class="metric">
          <span class="metric-label">Priced bridge $</span>
          <span class="metric-value">${formatMoney(totalBridgeDollars, true)}</span>
          <span class="metric-copy">Already issued.</span>
        </div>
        <div class="metric">
          <span class="metric-label">Round price</span>
          <span class="metric-value">${formatMoney(model.seriesA.roundPrice || 0)}</span>
          <span class="metric-copy">After SAFEs and pool sizing.</span>
        </div>
        <div class="metric">
          <span class="metric-label">Pool top-up</span>
          <span class="metric-value">${formatShares(model.seriesA.topUpShares || 0)}</span>
          <span class="metric-copy">Added before new money.</span>
        </div>
      </div>
    </section>
  `;
}

function renderControls() {
  const company = appState.scenario.company;
  const seriesA = appState.scenario.seriesA;
  const thresholds = appState.scenario.thresholds;
  const safeInstruments = appState.scenario.instruments.filter((instrument) => instrument.type === "safe");
  const pricedInstruments = appState.scenario.instruments.filter((instrument) => instrument.type === "priced");
  const totalSafeDollars = safeInstruments.reduce((sum, instrument) => sum + instrument.cashInvested, 0);
  const totalPricedDollars = pricedInstruments.reduce((sum, instrument) => sum + instrument.cashInvested, 0);

  const instrumentCards = appState.scenario.instruments.length
    ? appState.scenario.instruments
        .map((instrument, index) => {
          const isSafe = instrument.type === "safe";
          const summaryRows = isSafe
            ? [
                { label: "Type", value: "SAFE" },
                { label: "Cash", value: formatMoney(instrument.cashInvested, true) },
                { label: "Cap", value: formatMoney(instrument.postMoneyCap, true) },
                { label: "Discount", value: formatPercent(instrument.discountPercent ?? 0, 0) },
              ]
            : [
                { label: "Type", value: "Priced" },
                { label: "Cash", value: formatMoney(instrument.cashInvested, true) },
                { label: "Investor", value: instrument.investorLabel || "Investor" },
                { label: "Pre-money", value: formatMoney(instrument.preMoneyValuation, true) },
              ];

          return renderControlCard({
            cardKey: `instrument:${instrument.id}`,
            eyebrow: `Step ${index + 1}`,
            title: instrument.label,
            helperText: isSafe ? "SAFE" : "Priced bridge",
            summaryRows,
            className: "instrument-card",
            tagName: "article",
            titleTag: "h4",
            editorContent: `
              <div class="instrument-actions">
                <button class="button button-ghost" type="button" data-action="move-up" data-instrument-id="${escapeHtml(
                  instrument.id,
                )}">Up</button>
                <button class="button button-ghost" type="button" data-action="move-down" data-instrument-id="${escapeHtml(
                  instrument.id,
                )}">Down</button>
                <button class="button button-danger" type="button" data-action="remove-instrument" data-instrument-id="${escapeHtml(
                  instrument.id,
                )}">Remove</button>
              </div>
              <div class="instrument-meta">
                <div class="field-row">
                  <div class="field-copy">
                    <label>Instrument type</label>
                    <small>SAFE or priced equity</small>
                  </div>
                  <select
                    data-scope="instrument"
                    data-field="type"
                    data-instrument-id="${escapeHtml(instrument.id)}"
                  >
                    <option value="safe" ${isSafe ? "selected" : ""}>SAFE</option>
                    <option value="priced" ${!isSafe ? "selected" : ""}>Priced</option>
                  </select>
                </div>
                ${renderNumberField({
                  scope: "instrument",
                  field: "label",
                  label: "Label",
                  value: instrument.label,
                  hint: "Name shown in the cap table and waterfall.",
                  step: "any",
                  min: "0",
                  instrumentId: instrument.id,
                }).replace('type="number"', 'type="text"')}
                ${renderDualField({
                  scope: "instrument",
                  field: "cashInvested",
                  label: "Cash invested",
                  value: instrument.cashInvested,
                  hint: "Raw dollars invested in this instrument.",
                  step: "50000",
                  min: "0",
                  rangeMin: "0",
                  rangeMax: "20000000",
                  rangeStep: "50000",
                  instrumentId: instrument.id,
                })}
                ${
                  isSafe
                    ? `
                      ${renderDualField({
                        scope: "instrument",
                        field: "postMoneyCap",
                        label: "Post-money cap",
                        value: instrument.postMoneyCap,
                        hint: "Used for post-money SAFE ownership and cap-price conversion.",
                        step: "500000",
                        min: "100000",
                        rangeMin: "1000000",
                        rangeMax: "100000000",
                        rangeStep: "500000",
                        instrumentId: instrument.id,
                      })}
                      ${renderDualField({
                        scope: "instrument",
                        field: "discountPercent",
                        label: "Discount percent",
                        value: instrument.discountPercent ?? 0,
                        hint: "Optional discount versus the priced round share price.",
                        step: "1",
                        min: "0",
                        rangeMin: "0",
                        rangeMax: "50",
                        rangeStep: "1",
                        instrumentId: instrument.id,
                      })}
                    `
                    : `
                      ${renderNumberField({
                        scope: "instrument",
                        field: "investorLabel",
                        label: "Investor label",
                        value: instrument.investorLabel,
                        hint: "The cohort name that appears in the cap table.",
                        step: "any",
                        min: "0",
                        instrumentId: instrument.id,
                      }).replace('type="number"', 'type="text"')}
                      ${renderDualField({
                        scope: "instrument",
                        field: "preMoneyValuation",
                        label: "Pre-money valuation",
                        value: instrument.preMoneyValuation,
                        hint: "Share price is derived from this valuation and the current cap table.",
                        step: "500000",
                        min: "100000",
                        rangeMin: "1000000",
                        rangeMax: "100000000",
                        rangeStep: "500000",
                        instrumentId: instrument.id,
                      })}
                    `
                }
              </div>
            `,
          });
        })
        .join("")
    : '<p class="empty-copy">No pre-Series A bridge instruments yet. Add a SAFE or a priced round below.</p>';

  elements.controlsRoot.innerHTML = `
    <div class="controls-stack fade-in">
      ${renderControlCard({
        cardKey: "company",
        eyebrow: "Base Cap Table",
        title: "Existing shares",
        helperText: "Before bridges or SAFEs.",
        summaryRows: [
          { label: "Founders", value: formatShares(company.founderShares) },
          { label: "Employees", value: formatShares(company.employeeGrantedShares) },
          { label: "Option pool", value: formatShares(company.unissuedOptionPoolShares) },
          { label: "Existing investor", value: formatShares(company.existingInvestorShares) },
        ],
        editorContent: `
          <div class="field-grid">
            ${renderNumberField({
              scope: "company",
              field: "founderShares",
              label: "Founder shares",
              value: company.founderShares,
              hint: "Issued common.",
            })}
            ${renderNumberField({
              scope: "company",
              field: "employeeGrantedShares",
              label: "Employee granted shares",
              value: company.employeeGrantedShares,
              hint: "Issued employee equity.",
            })}
            ${renderNumberField({
              scope: "company",
              field: "unissuedOptionPoolShares",
              label: "Unissued option pool shares",
              value: company.unissuedOptionPoolShares,
              hint: "Reserved but ungranted.",
            })}
            ${renderNumberField({
              scope: "company",
              field: "existingInvestorShares",
              label: "Existing priced investor shares",
              value: company.existingInvestorShares,
              hint: "Optional existing investor block.",
            })}
          </div>
        `,
      })}

      ${renderControlCard({
        cardKey: "bridge-stack",
        eyebrow: "Bridge Stack",
        title: `Pre-${seriesA.label} instruments`,
        helperText: "Priced rounds issue now. SAFEs convert in the final round.",
        summaryRows: [
          { label: "Steps", value: String(appState.scenario.instruments.length) },
          { label: "SAFE $", value: formatMoney(totalSafeDollars, true) },
          { label: "Priced $", value: formatMoney(totalPricedDollars, true) },
          { label: "Mix", value: `${safeInstruments.length} SAFE / ${pricedInstruments.length} priced` },
        ],
        editorContent: `
          <div class="instrument-list">${instrumentCards}</div>
          <div class="add-actions">
            <button class="button button-primary" type="button" data-action="add-instrument" data-type="safe">
              Add SAFE
            </button>
            <button class="button" type="button" data-action="add-instrument" data-type="priced">
              Add priced round
            </button>
          </div>
        `,
      })}

      ${renderControlCard({
        cardKey: "series-a",
        eyebrow: "Round Inputs",
        title: seriesA.label,
        summaryRows: [
          { label: "Label", value: seriesA.label },
          { label: "Pre-money", value: formatMoney(seriesA.preMoneyValuation, true) },
          { label: "New money", value: formatMoney(seriesA.newMoneyAmount, true) },
          { label: "Pool target", value: formatPercent(seriesA.targetOptionPoolPercent, 1) },
        ],
        editorContent: `
          <div class="field-grid">
            ${renderNumberField({
              scope: "seriesA",
              field: "label",
              label: "Round label",
              value: seriesA.label,
              hint: "Rename if needed.",
              step: "any",
              min: "0",
            }).replace('type="number"', 'type="text"')}
            ${renderDualField({
              scope: "seriesA",
              field: "preMoneyValuation",
              label: "Pre-money valuation",
              value: seriesA.preMoneyValuation,
              hint: "Sets the pre-close price.",
              step: "500000",
              min: "100000",
              rangeMin: "1000000",
              rangeMax: "150000000",
              rangeStep: "500000",
            })}
            ${renderDualField({
              scope: "seriesA",
              field: "newMoneyAmount",
              label: "VC investment amount",
              value: seriesA.newMoneyAmount,
              hint: "Lead check size.",
              step: "50000",
              min: "0",
              rangeMin: "0",
              rangeMax: "30000000",
              rangeStep: "50000",
            })}
            ${renderDualField({
              scope: "seriesA",
              field: "targetOptionPoolPercent",
              label: "Target unissued pool %",
              value: seriesA.targetOptionPoolPercent,
              hint: "Post-close reserve target.",
              step: "0.5",
              min: "0",
              rangeMin: "0",
              rangeMax: "25",
              rangeStep: "0.5",
            })}
          </div>
        `,
      })}

      ${renderControlCard({
        cardKey: "thresholds",
        eyebrow: "Alert Floors",
        title: "Thresholds",
        summaryRows: [
          { label: "Founder", value: formatPercent(thresholds.founderMinOwnership, 1) },
          { label: "Existing investor", value: formatPercent(thresholds.existingInvestorMinOwnership, 1) },
          { label: "New lead", value: formatPercent(thresholds.finalRoundInvestorMinOwnership, 1) },
        ],
        editorContent: `
          <div class="field-grid">
            ${renderDualField({
              scope: "thresholds",
              field: "founderMinOwnership",
              label: "Founder minimum ownership %",
              value: thresholds.founderMinOwnership,
              hint: "Warn below this level.",
              step: "0.5",
              min: "0",
              rangeMin: "0",
              rangeMax: "80",
              rangeStep: "0.5",
            })}
            ${renderDualField({
              scope: "thresholds",
              field: "existingInvestorMinOwnership",
              label: "Existing investor minimum ownership %",
              value: thresholds.existingInvestorMinOwnership,
              hint: "Applies to prior priced cohorts.",
              step: "0.5",
              min: "0",
              rangeMin: "0",
              rangeMax: "40",
              rangeStep: "0.5",
            })}
            ${renderDualField({
              scope: "thresholds",
              field: "finalRoundInvestorMinOwnership",
              label: "Final-round investor minimum ownership %",
              value: thresholds.finalRoundInvestorMinOwnership,
              hint: "Warn if the new lead gets too little.",
              step: "0.5",
              min: "0",
              rangeMin: "0",
              rangeMax: "40",
              rangeStep: "0.5",
            })}
          </div>
        `,
      })}
    </div>
  `;
}

function buildColorMap(rows) {
  const paletteByCategory = {
    founder: ["#f5a623"],
    employee: ["#aeb8c2"],
    option_pool: ["#ffd166"],
    investor: ["#66b5ff", "#4f91d1", "#8bc7ff", "#2e6fae"],
    safe: ["#ff7b52", "#ff9f45", "#ffb36c", "#d9633b"],
    final_round: ["#5fe08e"],
  };
  const counters = {};
  const colorMap = new Map();

  for (const row of rows) {
    const palette = paletteByCategory[row.category] ?? ["#6a7f78"];
    const nextIndex = counters[row.category] ?? 0;
    colorMap.set(row.id, palette[Math.min(nextIndex, palette.length - 1)]);
    counters[row.category] = nextIndex + 1;
  }

  return colorMap;
}

function renderStackedBar(stage, colorMap) {
  return `
    <div class="stacked-bar" aria-hidden="true">
      ${stage.rows
        .map(
          (row) => `
            <div
              class="stacked-segment"
              style="width: ${Math.max(row.ownership * 100, 0.8).toFixed(3)}%; --segment-color: ${colorMap.get(
                row.id,
              )};"
              title="${escapeHtml(row.label)} ${formatFractionPercent(row.ownership)}"
            ></div>
          `,
        )
        .join("")}
    </div>
  `;
}

function renderStageCard(stage, colorMap) {
  return `
    <article class="stage-card">
      <p class="eyebrow">${escapeHtml(stage.name)}</p>
      <h3>${formatShares(stage.totalShares)} shares</h3>
      <p class="table-note">${escapeHtml(stage.note)}</p>
      ${renderStackedBar(stage, colorMap)}
      <div class="legend">
        ${stage.rows
          .map(
            (row) => `
              <div class="legend-row">
                <div class="legend-label">
                  <span class="color-dot" style="--segment-color: ${colorMap.get(row.id)}"></span>
                  <span>${escapeHtml(row.label)}</span>
                </div>
                <span>${formatFractionPercent(row.ownership)}</span>
                <span class="mono">${formatShares(row.shares)}</span>
              </div>
            `,
          )
          .join("")}
      </div>
    </article>
  `;
}

function renderStatus(model) {
  const summaryCard = `
    <section class="status-card">
      <div class="chip-row">
        <span class="pill">Founder ${formatFractionPercent(model.headlineMetrics.founderPostOwnership)}</span>
        <span class="pill">Priced ${formatFractionPercent(model.headlineMetrics.earlierPricedOwnership)}</span>
        <span class="pill">SAFE ${formatFractionPercent(model.headlineMetrics.safePreSeriesAOwnership)}</span>
        <span class="pill">${appState.scenario.seriesA.label} ${formatFractionPercent(
          model.headlineMetrics.finalRoundOwnership,
        )}</span>
      </div>
    </section>
  `;

  const errorCard = model.errors.length
    ? `
      <section class="status-card status-danger">
        <p class="eyebrow">Model</p>
        <h2>Pricing failed</h2>
        <ul>${model.errors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul>
      </section>
    `
    : "";

  const warningCard = model.warnings.length
    ? `
      <section class="status-card status-danger">
        <p class="eyebrow">Alerts</p>
        <h2>Thresholds tripped</h2>
        <ul>${model.warnings
          .map(
            (warning) =>
              `<li><strong>${escapeHtml(warning.title)}.</strong> ${escapeHtml(warning.body)}</li>`,
          )
          .join("")}</ul>
      </section>
    `
    : `
      <section class="status-card status-ok">
        <p class="eyebrow">Status</p>
        <h2>Within guardrails</h2>
        <p class="muted-copy">No configured dilution floor is breached.</p>
      </section>
    `;

  const interpretationCard = `
    <section class="status-card">
      <p class="eyebrow">Readout</p>
      <h2>Main drivers</h2>
      <ul>${model.interpretation.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
    </section>
  `;

  elements.statusRoot.innerHTML = `
    <div class="status-stack fade-in">
      ${summaryCard}
      ${errorCard}
      ${warningCard}
      ${interpretationCard}
    </div>
  `;
}

function renderWaterfall(model) {
  return `
    <section class="stage-card">
      <p class="eyebrow">Waterfall</p>
      <h3>Ownership by stage</h3>
      <div class="table-scroll">
        <table class="waterfall-table">
          <thead>
            <tr>
              <th>Cohort</th>
              <th>Current</th>
              <th>Pre-Series A</th>
              <th>Post-Series A</th>
              <th>Delta</th>
            </tr>
          </thead>
          <tbody>
            ${model.waterfall
              .map((row) => {
                const deltaClass = row.deltaFromCurrent < -1e-9 ? "delta-negative" : "delta-positive";

                return `
                  <tr>
                    <td>${escapeHtml(row.label)}</td>
                    <td>${formatFractionPercent(row.currentOwnership)}</td>
                    <td>${formatFractionPercent(row.preSeriesAOwnership)}</td>
                    <td>${formatFractionPercent(row.postSeriesAOwnership)}</td>
                    <td class="${deltaClass}">${formatFractionPercent(row.deltaFromCurrent)}</td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderInsights(model) {
  const pricedRows = model.pricedResults.length
    ? model.pricedResults
        .map(
          (result) => `
            <tr>
              <td>${escapeHtml(result.roundLabel)}</td>
              <td>${escapeHtml(result.investorLabel)}</td>
              <td>${formatMoney(result.cashInvested)}</td>
              <td>${formatMoney(result.sharePrice)}</td>
              <td>${formatShares(result.sharesIssued)}</td>
              <td>${formatFractionPercent(result.postRoundOwnership)}</td>
            </tr>
          `,
        )
        .join("")
    : `
      <tr>
        <td colspan="6" class="empty-copy">No priced bridge rounds before ${escapeHtml(
          appState.scenario.seriesA.label,
        )}.</td>
      </tr>
    `;

  const safeRows = model.safeResults.length
    ? model.safeResults
        .map(
          (safe) => `
            <tr>
              <td>${escapeHtml(safe.label)}</td>
              <td>${formatMoney(safe.cashInvested)}</td>
              <td>${formatMoney(safe.capPrice)}</td>
              <td>${formatMoney(safe.roundPathPrice)}</td>
              <td>${escapeHtml(safe.path)}</td>
              <td>${formatMoney(safe.conversionPrice)}</td>
              <td>${formatShares(safe.shares)}</td>
              <td>${formatFractionPercent(safe.preSeriesAOwnership)}</td>
            </tr>
          `,
        )
        .join("")
    : `
      <tr>
        <td colspan="8" class="empty-copy">No open SAFEs to convert.</td>
      </tr>
    `;

  return `
    <div class="stage-grid">
      <section class="instrument-insight">
        <p class="eyebrow">Priced</p>
        <h3>Bridge rounds</h3>
        <div class="table-scroll">
          <table class="insight-table">
            <thead>
              <tr>
                <th>Round</th>
                <th>Investor</th>
                <th>Cash</th>
                <th>Share price</th>
                <th>Shares issued</th>
                <th>Post-round ownership</th>
              </tr>
            </thead>
            <tbody>${pricedRows}</tbody>
          </table>
        </div>
      </section>

      <section class="instrument-insight">
        <p class="eyebrow">SAFE</p>
        <h3>Conversion</h3>
        <div class="table-scroll">
          <table class="insight-table">
            <thead>
              <tr>
                <th>SAFE</th>
                <th>Cash</th>
                <th>Cap price</th>
                <th>Round path</th>
                <th>Path used</th>
                <th>Final price</th>
                <th>Shares</th>
                <th>Pre-A ownership</th>
              </tr>
            </thead>
            <tbody>${safeRows}</tbody>
          </table>
        </div>
      </section>

      <section class="instrument-insight">
        <p class="eyebrow">Round</p>
        <h3>${escapeHtml(appState.scenario.seriesA.label)} math</h3>
        <div class="metric-grid">
          <div class="metric">
            <span class="metric-label">Pre-money valuation</span>
            <span class="metric-value">${formatMoney(appState.scenario.seriesA.preMoneyValuation, true)}</span>
            <span class="metric-copy">User input.</span>
          </div>
          <div class="metric">
            <span class="metric-label">New money</span>
            <span class="metric-value">${formatMoney(appState.scenario.seriesA.newMoneyAmount, true)}</span>
            <span class="metric-copy">Lead check.</span>
          </div>
          <div class="metric">
            <span class="metric-label">Share price</span>
            <span class="metric-value">${formatMoney(model.seriesA.roundPrice)}</span>
            <span class="metric-copy">After conversion and pool sizing.</span>
          </div>
          <div class="metric">
            <span class="metric-label">New-money shares</span>
            <span class="metric-value">${formatShares(model.seriesA.finalRoundShares)}</span>
            <span class="metric-copy">Sold to the new lead.</span>
          </div>
          <div class="metric">
            <span class="metric-label">Pool top-up shares</span>
            <span class="metric-value">${formatShares(model.seriesA.topUpShares)}</span>
            <span class="metric-copy">Added before new money.</span>
          </div>
          <div class="metric">
            <span class="metric-label">Target unissued pool</span>
            <span class="metric-value">${formatShares(model.seriesA.targetPoolShares)}</span>
            <span class="metric-copy">Post-close reserve.</span>
          </div>
        </div>
      </section>
    </div>
  `;
}

function renderResults(model) {
  const colorMap = buildColorMap(model.waterfall);

  elements.resultsRoot.innerHTML = `
    <div class="results-stack fade-in">
      <div class="stage-grid">
        ${renderStageCard(model.stages.current, colorMap)}
        ${renderStageCard(model.stages.preSeriesA, colorMap)}
        ${renderStageCard(model.stages.postSeriesA, colorMap)}
      </div>
      ${renderWaterfall(model)}
      ${renderInsights(model)}
    </div>
  `;
}

function renderOutputs() {
  const model = calculateScenario(appState.scenario);
  renderScenarioSummary(model);
  renderStatus(model);
  renderResults(model);
  syncUrlHash();
}

function fullRender() {
  renderPresetStrip();
  renderControls();
  renderOutputs();
}

function toggleControlCard(cardKey) {
  if (appState.pinnedControlCards.has(cardKey)) {
    appState.pinnedControlCards.delete(cardKey);
  } else {
    appState.pinnedControlCards.add(cardKey);
  }

  renderControls();
}

function findInstrument(instrumentId) {
  return appState.scenario.instruments.find((instrument) => instrument.id === instrumentId);
}

function syncMatchingInputs(syncKey, value, source) {
  const inputs = document.querySelectorAll("[data-sync-key]");

  for (const input of inputs) {
    if (input === source) {
      continue;
    }

    if (input.dataset.syncKey === syncKey) {
      input.value = value;
    }
  }
}

function addInstrument(type) {
  const next = createInstrument(type);
  const count = appState.scenario.instruments.filter((item) => item.type === type).length + 1;

  if (type === "safe") {
    next.label = `SAFE ${count}`;
  } else {
    next.label = `Bridge Round ${count}`;
    next.investorLabel = `Investor ${count}`;
  }

  markScenarioCustom();
  appState.scenario.instruments.push(next);
  appState.pinnedControlCards.add("bridge-stack");
  appState.pinnedControlCards.add(`instrument:${next.id}`);
  fullRender();
}

function removeInstrument(instrumentId) {
  markScenarioCustom();
  appState.pinnedControlCards.delete(`instrument:${instrumentId}`);
  appState.scenario.instruments = appState.scenario.instruments.filter(
    (instrument) => instrument.id !== instrumentId,
  );
  fullRender();
}

function moveInstrument(instrumentId, direction) {
  const index = appState.scenario.instruments.findIndex((instrument) => instrument.id === instrumentId);
  const nextIndex = direction === "up" ? index - 1 : index + 1;

  if (index < 0 || nextIndex < 0 || nextIndex >= appState.scenario.instruments.length) {
    return;
  }

  markScenarioCustom();
  const next = [...appState.scenario.instruments];
  [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
  appState.scenario.instruments = next;
  fullRender();
}

function convertInstrumentType(instrument, nextType) {
  if (instrument.type === nextType) {
    return instrument;
  }

  const converted = createInstrument(nextType);
  converted.id = instrument.id;
  converted.label = instrument.label;
  converted.cashInvested = instrument.cashInvested;

  if (nextType === "priced") {
    converted.investorLabel = instrument.label;
    converted.preMoneyValuation =
      instrument.type === "safe"
        ? Math.max(instrument.postMoneyCap * 1.6, 1000000)
        : converted.preMoneyValuation;
  } else {
    converted.postMoneyCap =
      instrument.type === "priced"
        ? Math.max(instrument.preMoneyValuation * 1.25, 1000000)
        : converted.postMoneyCap;
    converted.discountPercent = 0;
  }

  return converted;
}

function updateScenarioValue(target) {
  const scope = target.dataset.scope;
  const field = target.dataset.field;
  const instrumentId = target.dataset.instrumentId;
  const isNumericInput = target.type === "number" || target.type === "range";
  const nextValue = isNumericInput ? Number(target.value || 0) : target.value;

  if (scope === "company") {
    markScenarioCustom();
    appState.scenario.company[field] = nextValue;
    syncMatchingInputs(target.dataset.syncKey, target.value, target);
    renderOutputs();
    return;
  }

  if (scope === "seriesA") {
    markScenarioCustom();
    appState.scenario.seriesA[field] = nextValue;
    syncMatchingInputs(target.dataset.syncKey, target.value, target);
    renderOutputs();
    return;
  }

  if (scope === "thresholds") {
    markScenarioCustom();
    appState.scenario.thresholds[field] = nextValue;
    syncMatchingInputs(target.dataset.syncKey, target.value, target);
    renderOutputs();
    return;
  }

  if (scope !== "instrument") {
    return;
  }

  const instrument = findInstrument(instrumentId);

  if (!instrument) {
    return;
  }

  markScenarioCustom();

  if (field === "type") {
    const converted = convertInstrumentType(instrument, target.value);
    appState.scenario.instruments = appState.scenario.instruments.map((item) =>
      item.id === instrumentId ? converted : item,
    );
    fullRender();
    return;
  }

  instrument[field] = nextValue;
  syncMatchingInputs(target.dataset.syncKey, target.value, target);
  renderOutputs();
}

async function copyShareLink() {
  const shareUrl = window.location.href;

  try {
    await navigator.clipboard.writeText(shareUrl);
    elements.copyLink.textContent = "Copied";
    window.setTimeout(() => {
      elements.copyLink.textContent = "Copy Link";
    }, 1400);
  } catch (error) {
    elements.copyLink.textContent = "Copy Failed";
    window.setTimeout(() => {
      elements.copyLink.textContent = "Copy Link";
    }, 1400);
  }
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");

  if (!target) {
    return;
  }

  const action = target.dataset.action;

  if (action === "toggle-control-card") {
    toggleControlCard(target.dataset.cardKey);
    return;
  }

  if (action === "apply-preset") {
    appState.activePresetId = target.dataset.presetId;
    appState.scenario = makeScenarioFromPreset(appState.activePresetId);
    appState.pinnedControlCards.clear();
    fullRender();
    return;
  }

  if (action === "add-instrument") {
    addInstrument(target.dataset.type);
    return;
  }

  if (action === "remove-instrument") {
    removeInstrument(target.dataset.instrumentId);
    return;
  }

  if (action === "move-up") {
    moveInstrument(target.dataset.instrumentId, "up");
    return;
  }

  if (action === "move-down") {
    moveInstrument(target.dataset.instrumentId, "down");
  }
});

document.addEventListener("input", (event) => {
  const target = event.target;

  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  ) {
    if (target.dataset.scope && target.dataset.field) {
      updateScenarioValue(target);
    }
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;

  if (target instanceof HTMLSelectElement && target.dataset.scope && target.dataset.field) {
    updateScenarioValue(target);
  }
});

elements.copyLink.addEventListener("click", copyShareLink);

elements.duplicateScenario.addEventListener("click", () => {
  appState.scenario = duplicateScenario(appState.scenario);
  appState.pinnedControlCards.clear();
  fullRender();
});

elements.resetScenario.addEventListener("click", () => {
  const targetPreset = appState.activePresetId ?? "balanced-raise";
  appState.scenario = makeScenarioFromPreset(targetPreset);
  appState.pinnedControlCards.clear();
  fullRender();
});

window.addEventListener("hashchange", () => {
  appState.scenario = loadInitialScenario(window.location.hash);
  appState.activePresetId = appState.scenario.presetId ?? null;
  appState.pinnedControlCards.clear();
  fullRender();
});

fullRender();
