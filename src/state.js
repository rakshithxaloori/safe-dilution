import { clonePresetScenario, DEFAULT_THRESHOLDS, getDefaultScenario, getPresetById } from "./presets.js";

let nextInstrumentId = 1;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function safeNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function nextId() {
  const id = `instrument-${nextInstrumentId}`;
  nextInstrumentId += 1;
  return id;
}

export function createInstrument(type = "safe") {
  if (type === "priced") {
    return {
      id: nextId(),
      type: "priced",
      label: "Bridge Round",
      investorLabel: "Bridge investor",
      cashInvested: 1000000,
      preMoneyValuation: 14000000,
    };
  }

  return {
    id: nextId(),
    type: "safe",
    label: "New SAFE",
    cashInvested: 250000,
    postMoneyCap: 12000000,
    discountPercent: 0,
  };
}

function normalizeInstrument(instrument, fallbackType = "safe") {
  const type = instrument?.type === "priced" ? "priced" : fallbackType === "priced" ? "priced" : "safe";
  const normalized = type === "priced" ? createInstrument("priced") : createInstrument("safe");

  normalized.id = instrument?.id ?? normalized.id;
  normalized.type = type;
  normalized.label = typeof instrument?.label === "string" && instrument.label.trim()
    ? instrument.label.trim()
    : normalized.label;
  normalized.cashInvested = clamp(safeNumber(instrument?.cashInvested, normalized.cashInvested), 0, 1000000000);

  if (type === "priced") {
    normalized.investorLabel =
      typeof instrument?.investorLabel === "string" && instrument.investorLabel.trim()
        ? instrument.investorLabel.trim()
        : normalized.investorLabel;
    normalized.preMoneyValuation = clamp(
      safeNumber(instrument?.preMoneyValuation, normalized.preMoneyValuation),
      100000,
      5000000000,
    );
  } else {
    normalized.postMoneyCap = clamp(
      safeNumber(instrument?.postMoneyCap, normalized.postMoneyCap),
      100000,
      5000000000,
    );
    normalized.discountPercent = clamp(
      safeNumber(instrument?.discountPercent, normalized.discountPercent),
      0,
      80,
    );
  }

  return normalized;
}

export function normalizeScenario(rawScenario) {
  const base = getDefaultScenario();
  const next = clone(base);
  const incoming = rawScenario ?? {};

  next.presetId =
    typeof incoming.presetId === "string" && getPresetById(incoming.presetId)
      ? incoming.presetId
      : null;

  next.company = {
    founderShares: clamp(
      safeNumber(incoming.company?.founderShares, base.company.founderShares),
      0,
      1000000000,
    ),
    employeeGrantedShares: clamp(
      safeNumber(incoming.company?.employeeGrantedShares, base.company.employeeGrantedShares),
      0,
      1000000000,
    ),
    unissuedOptionPoolShares: clamp(
      safeNumber(incoming.company?.unissuedOptionPoolShares, base.company.unissuedOptionPoolShares),
      0,
      1000000000,
    ),
    existingInvestorShares: clamp(
      safeNumber(incoming.company?.existingInvestorShares, base.company.existingInvestorShares),
      0,
      1000000000,
    ),
    currency: "USD",
  };

  next.instruments = Array.isArray(incoming.instruments)
    ? incoming.instruments.map((instrument) => normalizeInstrument(instrument, instrument?.type))
    : [];

  next.seriesA = {
    label:
      typeof incoming.seriesA?.label === "string" && incoming.seriesA.label.trim()
        ? incoming.seriesA.label.trim()
        : base.seriesA.label,
    preMoneyValuation: clamp(
      safeNumber(incoming.seriesA?.preMoneyValuation, base.seriesA.preMoneyValuation),
      100000,
      5000000000,
    ),
    newMoneyAmount: clamp(
      safeNumber(incoming.seriesA?.newMoneyAmount, base.seriesA.newMoneyAmount),
      0,
      1000000000,
    ),
    targetOptionPoolPercent: clamp(
      safeNumber(
        incoming.seriesA?.targetOptionPoolPercent,
        base.seriesA.targetOptionPoolPercent,
      ),
      0,
      50,
    ),
  };

  next.thresholds = {
    founderMinOwnership: clamp(
      safeNumber(incoming.thresholds?.founderMinOwnership, DEFAULT_THRESHOLDS.founderMinOwnership),
      0,
      95,
    ),
    existingInvestorMinOwnership: clamp(
      safeNumber(
        incoming.thresholds?.existingInvestorMinOwnership,
        DEFAULT_THRESHOLDS.existingInvestorMinOwnership,
      ),
      0,
      95,
    ),
    finalRoundInvestorMinOwnership: clamp(
      safeNumber(
        incoming.thresholds?.finalRoundInvestorMinOwnership,
        DEFAULT_THRESHOLDS.finalRoundInvestorMinOwnership,
      ),
      0,
      95,
    ),
  };

  return next;
}

function stripIds(scenario) {
  return {
    presetId: scenario.presetId,
    company: clone(scenario.company),
    instruments: scenario.instruments.map((instrument) => {
      if (instrument.type === "priced") {
        return {
          type: "priced",
          label: instrument.label,
          investorLabel: instrument.investorLabel,
          cashInvested: instrument.cashInvested,
          preMoneyValuation: instrument.preMoneyValuation,
        };
      }

      return {
        type: "safe",
        label: instrument.label,
        cashInvested: instrument.cashInvested,
        postMoneyCap: instrument.postMoneyCap,
        discountPercent: instrument.discountPercent,
      };
    }),
    seriesA: clone(scenario.seriesA),
    thresholds: clone(scenario.thresholds),
  };
}

export function serializeScenarioToHash(scenario) {
  return encodeURIComponent(JSON.stringify(stripIds(scenario)));
}

export function deserializeScenarioFromHash(hashValue) {
  if (!hashValue) {
    return null;
  }

  const rawHash = hashValue.startsWith("#") ? hashValue.slice(1) : hashValue;

  if (!rawHash) {
    return null;
  }

  try {
    return normalizeScenario(JSON.parse(decodeURIComponent(rawHash)));
  } catch (error) {
    return null;
  }
}

export function cloneScenario(scenario) {
  return normalizeScenario(clone(scenario));
}

export function loadInitialScenario(hashValue) {
  return deserializeScenarioFromHash(hashValue) ?? normalizeScenario(getDefaultScenario());
}

export function makeScenarioFromPreset(presetId) {
  return normalizeScenario(clonePresetScenario(presetId));
}

export function duplicateScenario(scenario) {
  const next = cloneScenario(scenario);
  next.presetId = null;
  return next;
}
