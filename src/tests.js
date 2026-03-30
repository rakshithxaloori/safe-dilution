import { calculateScenario } from "./calculator.js";
import { listPresetCards } from "./presets.js";
import { makeScenarioFromPreset } from "./state.js";

const summaryElement = document.querySelector("#test-summary");
const resultsElement = document.querySelector("#test-results");
const runButton = document.querySelector("#run-tests");

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertNear(actual, expected, tolerance, message) {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(`${message} Expected ${expected}, received ${actual}.`);
  }
}

function stageTotal(stage) {
  return stage.rows.reduce((sum, row) => sum + row.ownership, 0);
}

function findWaterfallRow(model, label) {
  return model.waterfall.find((row) => row.label === label);
}

function createBaseScenario() {
  return {
    presetId: null,
    company: {
      founderShares: 10000000,
      employeeGrantedShares: 0,
      unissuedOptionPoolShares: 0,
      existingInvestorShares: 0,
      currency: "USD",
    },
    instruments: [],
    seriesA: {
      label: "Series A",
      preMoneyValuation: 20000000,
      newMoneyAmount: 5000000,
      targetOptionPoolPercent: 0,
    },
    thresholds: {
      founderMinOwnership: 40,
      existingInvestorMinOwnership: 10,
      finalRoundInvestorMinOwnership: 15,
    },
  };
}

function runAllTests() {
  const cases = [];
  const presets = listPresetCards();

  for (const preset of presets) {
    cases.push({
      name: `${preset.name} cap tables sum to 100%`,
      run() {
        const model = calculateScenario(makeScenarioFromPreset(preset.id));
        assert(model.errors.length === 0, `${preset.name} should not produce pricing errors.`);
        assertNear(stageTotal(model.stages.current), 1, 1e-9, "Current stage must sum to 100%.");
        assertNear(stageTotal(model.stages.preSeriesA), 1, 1e-9, "Pre-Series A stage must sum to 100%.");
        assertNear(stageTotal(model.stages.postSeriesA), 1, 1e-9, "Post-Series A stage must sum to 100%.");
      },
    });
  }

  cases.push({
    name: "Priced-only round matches expected dilution",
    run() {
      const scenario = createBaseScenario();
      const model = calculateScenario(scenario);
      assert(model.errors.length === 0, "Priced-only scenario should price cleanly.");
      assertNear(model.seriesA.roundPrice, 2, 1e-9, "Share price should equal valuation divided by pre-money shares.");
      assertNear(model.headlineMetrics.finalRoundOwnership, 0.2, 1e-9, "Final investor should own 20% post-close.");
      assertNear(model.headlineMetrics.founderPostOwnership, 0.8, 1e-9, "Founders should retain 80% post-close.");
    },
  });

  cases.push({
    name: "Lower SAFE caps or more SAFE dollars never help founder ownership",
    run() {
      const baseline = makeScenarioFromPreset("balanced-raise");
      const lowerCap = clone(baseline);
      lowerCap.instruments[1].postMoneyCap = 12000000;
      lowerCap.presetId = null;
      const higherDollars = clone(baseline);
      higherDollars.instruments[1].cashInvested = 900000;
      higherDollars.presetId = null;

      const baselineFounder = calculateScenario(baseline).headlineMetrics.founderPostOwnership;
      const lowerCapFounder = calculateScenario(lowerCap).headlineMetrics.founderPostOwnership;
      const higherDollarFounder = calculateScenario(higherDollars).headlineMetrics.founderPostOwnership;

      assert(
        lowerCapFounder <= baselineFounder + 1e-9,
        "Lowering a SAFE cap should not improve founder ownership.",
      );
      assert(
        higherDollarFounder <= baselineFounder + 1e-9,
        "Increasing SAFE dollars should not improve founder ownership.",
      );
    },
  });

  cases.push({
    name: "Larger option-pool top-ups never help founders or earlier priced investors",
    run() {
      const smallerPool = makeScenarioFromPreset("balanced-raise");
      smallerPool.seriesA.targetOptionPoolPercent = 5;
      smallerPool.presetId = null;
      const largerPool = clone(smallerPool);
      largerPool.seriesA.targetOptionPoolPercent = 15;

      const smallerModel = calculateScenario(smallerPool);
      const largerModel = calculateScenario(largerPool);
      const smallerSeed = findWaterfallRow(smallerModel, "Seed lead");
      const largerSeed = findWaterfallRow(largerModel, "Seed lead");

      assert(
        largerModel.headlineMetrics.founderPostOwnership <=
          smallerModel.headlineMetrics.founderPostOwnership + 1e-9,
        "A larger pool top-up should not improve founder ownership.",
      );
      assert(
        largerSeed.postSeriesAOwnership <= smallerSeed.postSeriesAOwnership + 1e-9,
        "A larger pool top-up should not improve earlier priced investor ownership.",
      );
    },
  });

  cases.push({
    name: "Round-price and discount paths beat a high SAFE cap when appropriate",
    run() {
      const roundPriceScenario = createBaseScenario();
      roundPriceScenario.instruments = [
        {
          type: "safe",
          id: "round-price-safe",
          label: "High cap SAFE",
          cashInvested: 1000000,
          postMoneyCap: 50000000,
          discountPercent: 0,
        },
      ];
      roundPriceScenario.seriesA.preMoneyValuation = 5000000;
      roundPriceScenario.seriesA.newMoneyAmount = 1000000;

      const discountScenario = clone(roundPriceScenario);
      discountScenario.instruments[0].id = "discount-safe";
      discountScenario.instruments[0].discountPercent = 20;

      const roundPriceModel = calculateScenario(roundPriceScenario);
      const discountModel = calculateScenario(discountScenario);

      assert(roundPriceModel.safeResults[0].path === "Round price", "SAFE should use the round-price path.");
      assert(discountModel.safeResults[0].path === "Discount", "SAFE should use the discount path when it is cheaper.");
      assert(
        discountModel.safeResults[0].conversionPrice <
          roundPriceModel.safeResults[0].conversionPrice - 1e-9,
        "Discount path should yield a lower conversion price than the plain round price.",
      );
    },
  });

  cases.push({
    name: "Preset warnings behave as expected",
    run() {
      const founderStress = calculateScenario(makeScenarioFromPreset("founder-over-diluted"));
      const balanced = calculateScenario(makeScenarioFromPreset("balanced-raise"));

      assert(
        founderStress.warnings.some((warning) => warning.title.includes("Founders")),
        "Founder stress preset should warn about founder dilution.",
      );
      assert(balanced.warnings.length === 0, "Balanced preset should not trip warnings.");
    },
  });

  return cases.map((testCase) => {
    try {
      testCase.run();
      return { name: testCase.name, status: "passed", details: "Passed." };
    } catch (error) {
      return {
        name: testCase.name,
        status: "failed",
        details: error instanceof Error ? error.message : String(error),
      };
    }
  });
}

function renderResults(results) {
  const passed = results.filter((result) => result.status === "passed").length;
  const failed = results.length - passed;

  document.body.dataset.testStatus = failed === 0 ? "passed" : "failed";
  document.body.dataset.testCount = String(results.length);
  window.__SAFE_TEST_RESULTS__ = { passed, failed, results };

  summaryElement.innerHTML = `
    <p class="eyebrow">${failed === 0 ? "All clear" : "Failures detected"}</p>
    <h2>${passed} / ${results.length} tests passed</h2>
    <p class="muted-copy">
      ${
        failed === 0
          ? "All browser-side calculator checks passed."
          : "At least one calculator or UI expectation failed. Inspect the cases below."
      }
    </p>
  `;

  resultsElement.innerHTML = results
    .map(
      (result) => `
        <section class="test-case ${result.status === "passed" ? "test-pass" : "test-fail"}">
          <h3>${result.status === "passed" ? "PASS" : "FAIL"}: ${result.name}</h3>
          <p>${result.details}</p>
        </section>
      `,
    )
    .join("");
}

function runAndRender() {
  renderResults(runAllTests());
}

runButton.addEventListener("click", runAndRender);
runAndRender();
