const DEFAULT_THRESHOLDS = {
  founderMinOwnership: 40,
  existingInvestorMinOwnership: 10,
  finalRoundInvestorMinOwnership: 15,
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

const PRESETS = [
  {
    id: "founder-over-diluted",
    name: "Founder Over-Diluted",
    summary: "Low-cap SAFEs stack up and push founder ownership down fast.",
    tone: "Founder risk",
    scenario: {
      presetId: "founder-over-diluted",
      company: {
        founderShares: 8500000,
        employeeGrantedShares: 500000,
        unissuedOptionPoolShares: 1000000,
        existingInvestorShares: 0,
        currency: "USD",
      },
      instruments: [
        {
          type: "safe",
          label: "Angel SAFE I",
          cashInvested: 1200000,
          postMoneyCap: 5000000,
          discountPercent: 0,
        },
        {
          type: "safe",
          label: "Angel SAFE II",
          cashInvested: 500000,
          postMoneyCap: 5500000,
          discountPercent: 0,
        },
        {
          type: "safe",
          label: "Bridge SAFE",
          cashInvested: 250000,
          postMoneyCap: 7500000,
          discountPercent: 10,
        },
      ],
      seriesA: {
        label: "Series A",
        preMoneyValuation: 18000000,
        newMoneyAmount: 6000000,
        targetOptionPoolPercent: 12,
      },
      thresholds: clone(DEFAULT_THRESHOLDS),
    },
  },
  {
    id: "earlier-investors-squeezed",
    name: "Earlier Investors Squeezed",
    summary: "Seed plus a heavy SAFE bridge leaves too little room for the next lead.",
    tone: "Investor squeeze",
    scenario: {
      presetId: "earlier-investors-squeezed",
      company: {
        founderShares: 8000000,
        employeeGrantedShares: 750000,
        unissuedOptionPoolShares: 1250000,
        existingInvestorShares: 0,
        currency: "USD",
      },
      instruments: [
        {
          type: "priced",
          label: "Seed Round",
          investorLabel: "Seed lead",
          cashInvested: 2500000,
          preMoneyValuation: 10000000,
        },
        {
          type: "safe",
          label: "Bridge SAFE I",
          cashInvested: 1000000,
          postMoneyCap: 5000000,
          discountPercent: 0,
        },
        {
          type: "safe",
          label: "Bridge SAFE II",
          cashInvested: 600000,
          postMoneyCap: 6000000,
          discountPercent: 15,
        },
      ],
      seriesA: {
        label: "Series A",
        preMoneyValuation: 32000000,
        newMoneyAmount: 8000000,
        targetOptionPoolPercent: 10,
      },
      thresholds: clone(DEFAULT_THRESHOLDS),
    },
  },
  {
    id: "balanced-raise",
    name: "Balanced Raise",
    summary: "A clean seed plus a modest SAFE leaves room for the Series A.",
    tone: "Balanced",
    scenario: {
      presetId: "balanced-raise",
      company: {
        founderShares: 8000000,
        employeeGrantedShares: 750000,
        unissuedOptionPoolShares: 1250000,
        existingInvestorShares: 0,
        currency: "USD",
      },
      instruments: [
        {
          type: "priced",
          label: "Seed Round",
          investorLabel: "Seed lead",
          cashInvested: 2000000,
          preMoneyValuation: 12000000,
        },
        {
          type: "safe",
          label: "Extension SAFE",
          cashInvested: 500000,
          postMoneyCap: 20000000,
          discountPercent: 0,
        },
      ],
      seriesA: {
        label: "Series A",
        preMoneyValuation: 32000000,
        newMoneyAmount: 8000000,
        targetOptionPoolPercent: 10,
      },
      thresholds: clone(DEFAULT_THRESHOLDS),
    },
  },
];

export { DEFAULT_THRESHOLDS, PRESETS };

export function getPresetById(presetId) {
  return PRESETS.find((preset) => preset.id === presetId) ?? null;
}

export function getDefaultScenario() {
  return clone(PRESETS[2].scenario);
}

export function clonePresetScenario(presetId) {
  const preset = getPresetById(presetId);
  return preset ? clone(preset.scenario) : getDefaultScenario();
}

export function listPresetCards() {
  return PRESETS.map((preset) => ({
    id: preset.id,
    name: preset.name,
    summary: preset.summary,
    tone: preset.tone,
    scenario: clone(preset.scenario),
  }));
}
