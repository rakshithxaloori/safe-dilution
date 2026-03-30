const EPSILON = 1e-9;
const ITERATION_LIMIT = 200;
const RELATIVE_TOLERANCE = 1e-8;

const CATEGORY_ORDER = {
  founder: 1,
  employee: 2,
  option_pool: 3,
  investor: 4,
  safe: 5,
  final_round: 6,
};

function percentageToFraction(value) {
  return Number(value || 0) / 100;
}

function sumShares(cohorts) {
  return cohorts.reduce((total, cohort) => total + cohort.shares, 0);
}

function cloneCohorts(cohorts) {
  return cohorts.map((cohort) => ({ ...cohort, meta: { ...cohort.meta } }));
}

function addOrReplaceCohort(cohorts, nextCohort) {
  const next = cloneCohorts(cohorts);
  const index = next.findIndex((cohort) => cohort.id === nextCohort.id);

  if (index >= 0) {
    next[index] = { ...next[index], ...nextCohort, meta: { ...next[index].meta, ...nextCohort.meta } };
    return next;
  }

  next.push(nextCohort);
  return next;
}

function buildBaseCohorts(scenario) {
  const company = scenario.company;
  const cohorts = [
    {
      id: "founders",
      label: "Founders",
      category: "founder",
      shares: company.founderShares,
      thresholdEligible: false,
      meta: {},
    },
    {
      id: "employee-grants",
      label: "Employee grants",
      category: "employee",
      shares: company.employeeGrantedShares,
      thresholdEligible: false,
      meta: {},
    },
    {
      id: "option-pool",
      label: "Unissued option pool",
      category: "option_pool",
      shares: company.unissuedOptionPoolShares,
      thresholdEligible: false,
      meta: {},
    },
    {
      id: "existing-priced-investors",
      label: "Existing priced investors",
      category: "investor",
      shares: company.existingInvestorShares,
      thresholdEligible: true,
      meta: { cohortType: "existing" },
    },
  ];

  return cohorts.filter((cohort) => cohort.shares > EPSILON);
}

function sortRows(rows) {
  return [...rows].sort((left, right) => {
    const categoryGap =
      (CATEGORY_ORDER[left.category] ?? 99) - (CATEGORY_ORDER[right.category] ?? 99);
    if (categoryGap !== 0) {
      return categoryGap;
    }

    if (Math.abs(right.shares - left.shares) > EPSILON) {
      return right.shares - left.shares;
    }

    return left.label.localeCompare(right.label);
  });
}

function buildStage(name, note, cohorts) {
  const filtered = sortRows(cohorts.filter((cohort) => cohort.shares > EPSILON));
  const totalShares = sumShares(filtered);

  return {
    name,
    note,
    totalShares,
    rows: filtered.map((cohort) => ({
      ...cohort,
      ownership: totalShares > 0 ? cohort.shares / totalShares : 0,
    })),
  };
}

function applyPricedRound(cohorts, instrument) {
  const currentTotal = sumShares(cohorts);

  if (currentTotal <= EPSILON) {
    throw new Error(`Cannot price ${instrument.label} against an empty cap table.`);
  }

  if (instrument.preMoneyValuation <= EPSILON) {
    throw new Error(`${instrument.label} needs a positive pre-money valuation.`);
  }

  const sharePrice = instrument.preMoneyValuation / currentTotal;
  const newShares = instrument.cashInvested / sharePrice;
  const investorLabel = instrument.investorLabel?.trim() || instrument.label;
  const nextCohort = {
    id: instrument.id,
    label: investorLabel,
    category: "investor",
    shares: newShares,
    thresholdEligible: true,
    meta: {
      cohortType: "priced-round",
      roundLabel: instrument.label,
      sharePrice,
      cashInvested: instrument.cashInvested,
    },
  };

  return {
    cohorts: addOrReplaceCohort(cohorts, nextCohort),
    result: {
      id: instrument.id,
      roundLabel: instrument.label,
      investorLabel,
      sharePrice,
      sharesIssued: newShares,
      postRoundOwnership: newShares / (currentTotal + newShares),
      preMoneyValuation: instrument.preMoneyValuation,
      cashInvested: instrument.cashInvested,
    },
  };
}

function evaluateSafeConversion(preSeriesACohorts, safes, seriesA) {
  const preSafeShares = sumShares(preSeriesACohorts);
  const currentPoolShares =
    preSeriesACohorts.find((cohort) => cohort.id === "option-pool")?.shares ?? 0;
  const targetPoolFraction = percentageToFraction(seriesA.targetOptionPoolPercent);
  const roundMultiple = seriesA.preMoneyValuation > EPSILON
    ? seriesA.newMoneyAmount / seriesA.preMoneyValuation
    : 0;
  const k = targetPoolFraction * (1 + roundMultiple);

  if (seriesA.preMoneyValuation <= EPSILON) {
    throw new Error("Series A pre-money valuation must be greater than zero.");
  }

  if (k >= 1 - EPSILON) {
    throw new Error("The option-pool target is impossible for the current round size.");
  }

  const soldViaCaps = safes.reduce((total, safe) => {
    const sold = safe.postMoneyCap > EPSILON ? safe.cashInvested / safe.postMoneyCap : 0;
    return total + Math.max(0, sold);
  }, 0);

  let guessTotal = preSafeShares / Math.max(0.05, 1 - Math.min(soldViaCaps, 0.9));
  let finalSnapshot = null;

  function evaluate(totalPreSeriesAShares) {
    const nonPoolShares = Math.max(0, totalPreSeriesAShares - currentPoolShares);
    const targetPoolShares =
      k <= EPSILON ? currentPoolShares : Math.max(currentPoolShares, (k * nonPoolShares) / (1 - k));
    const preMoneyShares = nonPoolShares + targetPoolShares;
    const roundPrice = seriesA.preMoneyValuation / preMoneyShares;

    const safeResults = safes.map((safe) => {
      const capPrice = safe.postMoneyCap / totalPreSeriesAShares;
      const roundPathPrice =
        roundPrice * (1 - percentageToFraction(safe.discountPercent ?? 0));
      const roundPathLabel = safe.discountPercent > EPSILON ? "Discount" : "Round price";
      const useCapPath = capPrice + EPSILON < roundPathPrice;
      const chosenPrice = useCapPath ? capPrice : roundPathPrice;

      if (!Number.isFinite(chosenPrice) || chosenPrice <= EPSILON) {
        throw new Error(`${safe.label} produced a non-positive conversion price.`);
      }

      const shares = safe.cashInvested / chosenPrice;

      return {
        id: safe.id,
        label: safe.label,
        capPrice,
        roundPathPrice,
        conversionPrice: chosenPrice,
        path: useCapPath ? "Cap" : roundPathLabel,
        shares,
        discountPercent: safe.discountPercent ?? 0,
        cashInvested: safe.cashInvested,
        postMoneyCap: safe.postMoneyCap,
      };
    });

    return {
      targetPoolShares,
      preMoneyShares,
      roundPrice,
      safeResults,
      totalSafeShares: safeResults.reduce((total, safe) => total + safe.shares, 0),
    };
  }

  for (let iteration = 0; iteration < ITERATION_LIMIT; iteration += 1) {
    const snapshot = evaluate(guessTotal);
    const nextGuess = preSafeShares + snapshot.totalSafeShares;

    if (!Number.isFinite(nextGuess) || nextGuess <= EPSILON) {
      throw new Error("SAFE conversion failed because the cap table became non-finite.");
    }

    if (
      Math.abs(nextGuess - guessTotal) <=
      RELATIVE_TOLERANCE * Math.max(1, guessTotal, nextGuess)
    ) {
      finalSnapshot = evaluate(nextGuess);
      guessTotal = nextGuess;
      break;
    }

    guessTotal = guessTotal + (nextGuess - guessTotal) * 0.5;
  }

  if (!finalSnapshot) {
    throw new Error("SAFE conversion did not converge. Lower the SAFE load or simplify the terms.");
  }

  const topUpShares = Math.max(0, finalSnapshot.targetPoolShares - currentPoolShares);
  const finalRoundShares = seriesA.newMoneyAmount / finalSnapshot.roundPrice;
  const safeCohorts = finalSnapshot.safeResults.map((safe) => ({
    id: safe.id,
    label: safe.label,
    category: "safe",
    shares: safe.shares,
    thresholdEligible: false,
    meta: {
      cohortType: "safe",
      path: safe.path,
      conversionPrice: safe.conversionPrice,
    },
  }));

  return {
    safeResults: finalSnapshot.safeResults.map((safe) => ({
      ...safe,
      preSeriesAOwnership:
        (safe.shares /
          (preSafeShares + finalSnapshot.safeResults.reduce((total, item) => total + item.shares, 0))) ||
        0,
    })),
    safeCohorts,
    roundPrice: finalSnapshot.roundPrice,
    topUpShares,
    targetPoolShares: finalSnapshot.targetPoolShares,
    finalRoundShares,
    preSeriesAShareCount: preSafeShares + finalSnapshot.totalSafeShares,
    postMoneyShares: finalSnapshot.preMoneyShares + finalRoundShares,
  };
}

function stageOwnershipById(stage, id) {
  return stage.rows.find((row) => row.id === id)?.ownership ?? 0;
}

function stageOwnershipByCategory(stage, category) {
  return stage.rows
    .filter((row) => row.category === category)
    .reduce((total, row) => total + row.ownership, 0);
}

function buildWaterfall(currentStage, preSeriesAStage, postSeriesAStage) {
  const orderedIds = [];
  const records = new Map();

  for (const stage of [currentStage, preSeriesAStage, postSeriesAStage]) {
    for (const row of stage.rows) {
      if (!records.has(row.id)) {
        orderedIds.push(row.id);
        records.set(row.id, {
          id: row.id,
          label: row.label,
          category: row.category,
          thresholdEligible: row.thresholdEligible,
        });
      }
    }
  }

  return orderedIds.map((id) => {
    const info = records.get(id);
    const currentOwnership = stageOwnershipById(currentStage, id);
    const preSeriesAOwnership = stageOwnershipById(preSeriesAStage, id);
    const postSeriesAOwnership = stageOwnershipById(postSeriesAStage, id);

    return {
      ...info,
      currentOwnership,
      preSeriesAOwnership,
      postSeriesAOwnership,
      deltaFromCurrent: postSeriesAOwnership - currentOwnership,
    };
  });
}

function buildWarnings(model, scenario) {
  const warnings = [];
  const founderPost = stageOwnershipByCategory(model.stages.postSeriesA, "founder") * 100;
  const finalRoundPost =
    stageOwnershipById(model.stages.postSeriesA, "series-a-investor") * 100;
  const safePre = stageOwnershipByCategory(model.stages.preSeriesA, "safe") * 100;

  if (founderPost < scenario.thresholds.founderMinOwnership - EPSILON) {
    warnings.push({
      title: "Founders are over-diluted",
      body: `Founder ownership falls to ${founderPost.toFixed(
        1,
      )}%, below the ${scenario.thresholds.founderMinOwnership.toFixed(1)}% floor.`,
    });
  }

  const squeezedInvestors = model.waterfall.filter(
    (row) =>
      row.category === "investor" &&
      row.thresholdEligible &&
      row.id !== "series-a-investor" &&
      row.postSeriesAOwnership * 100 <
        scenario.thresholds.existingInvestorMinOwnership - EPSILON,
  );

  for (const investor of squeezedInvestors) {
    warnings.push({
      title: `${investor.label} gets squeezed`,
      body: `${investor.label} ends at ${(investor.postSeriesAOwnership * 100).toFixed(
        1,
      )}%, below the ${scenario.thresholds.existingInvestorMinOwnership.toFixed(1)}% investor floor.`,
    });
  }

  if (
    scenario.seriesA.newMoneyAmount > EPSILON &&
    finalRoundPost < scenario.thresholds.finalRoundInvestorMinOwnership - EPSILON
  ) {
    warnings.push({
      title: "Series A investors are under-sized",
      body: `${scenario.seriesA.label} investors only buy ${finalRoundPost.toFixed(
        1,
      )}% post-close, below the ${scenario.thresholds.finalRoundInvestorMinOwnership.toFixed(
        1,
      )}% target.`,
    });
  }

  if (safePre > 25) {
    warnings.push({
      title: "Too much equity is already spoken for",
      body: `Open SAFEs convert into ${safePre.toFixed(
        1,
      )}% of the company before the Series A pool top-up and new money even arrive.`,
    });
  }

  return warnings;
}

function buildInterpretation(model, scenario, warnings) {
  const founderStart = stageOwnershipByCategory(model.stages.current, "founder") * 100;
  const founderPost = stageOwnershipByCategory(model.stages.postSeriesA, "founder") * 100;
  const safePre = stageOwnershipByCategory(model.stages.preSeriesA, "safe") * 100;
  const pricedPre = stageOwnershipByCategory(model.stages.preSeriesA, "investor") * 100;
  const finalRoundPost =
    stageOwnershipById(model.stages.postSeriesA, "series-a-investor") * 100;
  const poolTopUpPost =
    model.seriesA.topUpShares > EPSILON && model.stages.postSeriesA.totalShares > EPSILON
      ? (model.seriesA.topUpShares / model.stages.postSeriesA.totalShares) * 100
      : 0;

  const lines = [
    `Founders move from ${founderStart.toFixed(1)}% today to ${founderPost.toFixed(
      1,
    )}% after the priced round closes.`,
    `Before ${scenario.seriesA.label}, earlier priced investors own ${pricedPre.toFixed(
      1,
    )}% and open SAFEs convert into ${safePre.toFixed(1)}% of the cap table.`,
  ];

  if (model.seriesA.topUpShares > EPSILON) {
    lines.push(
      `The option pool expands by ${Math.round(
        model.seriesA.topUpShares,
      ).toLocaleString("en-US")} shares to reach a ${scenario.seriesA.targetOptionPoolPercent.toFixed(
        1,
      )}% post-close reserve, which adds another ${poolTopUpPost.toFixed(1)}% dilution.`,
    );
  }

  if (warnings.length === 0) {
    lines.push(
      `${scenario.seriesA.label} investors still buy ${finalRoundPost.toFixed(
        1,
      )}% post-close, so this stays in the healthy range for founders and prior priced investors.`,
    );
    return lines;
  }

  if (safePre > 25 || finalRoundPost < scenario.thresholds.finalRoundInvestorMinOwnership) {
    lines.push(
      `Too much equity is already spoken for before the priced round, so ${scenario.seriesA.label} investors only land at ${finalRoundPost.toFixed(
        1,
      )}% post-close.`,
    );
  } else if (founderPost < scenario.thresholds.founderMinOwnership) {
    lines.push("Most of the dilution burden lands on founders because the bridge converts before new money comes in.");
  } else {
    lines.push("The round still closes, but one of the earlier investor cohorts loses more ownership than the target guardrail allows.");
  }

  return lines;
}

export function calculateScenario(scenario) {
  const baseCohorts = buildBaseCohorts(scenario);
  const currentStage = buildStage(
    "Current cap table",
    "Current fully diluted ownership before the listed bridge instruments.",
    baseCohorts,
  );
  const pricedResults = [];
  const safes = [];
  let postPricedCohorts = cloneCohorts(baseCohorts);

  for (const instrument of scenario.instruments) {
    if (instrument.type === "priced") {
      const pricedRound = applyPricedRound(postPricedCohorts, instrument);
      postPricedCohorts = pricedRound.cohorts;
      pricedResults.push(pricedRound.result);
      continue;
    }

    safes.push(instrument);
  }

  const errors = [];
  let preSeriesAStage = buildStage(
    "Pre-Series A (as-converted)",
    "Earlier priced rounds are applied and SAFEs convert using the modeled Series A terms.",
    postPricedCohorts,
  );
  let postSeriesAStage = buildStage(
    "Post-Series A",
    "After SAFE conversion, pool top-up, and new-money issuance.",
    postPricedCohorts,
  );
  let safeResults = [];
  let seriesAResult = {
    roundPrice: 0,
    topUpShares: 0,
    targetPoolShares:
      postPricedCohorts.find((cohort) => cohort.id === "option-pool")?.shares ?? 0,
    finalRoundShares: 0,
  };

  try {
    const conversion = evaluateSafeConversion(postPricedCohorts, safes, scenario.seriesA);
    safeResults = conversion.safeResults;

    const preSeriesACohorts = cloneCohorts(postPricedCohorts);
    for (const safeCohort of conversion.safeCohorts) {
      preSeriesACohorts.push(safeCohort);
    }
    preSeriesAStage = buildStage(
      "Pre-Series A (as-converted)",
      "Earlier priced rounds are applied and SAFEs convert using the modeled Series A terms.",
      preSeriesACohorts,
    );

    const postSeriesACohorts = cloneCohorts(preSeriesACohorts).map((cohort) =>
      cohort.id === "option-pool"
        ? { ...cohort, shares: conversion.targetPoolShares }
        : cohort,
    );

    if (!postSeriesACohorts.find((cohort) => cohort.id === "option-pool")) {
      postSeriesACohorts.push({
        id: "option-pool",
        label: "Unissued option pool",
        category: "option_pool",
        shares: conversion.targetPoolShares,
        thresholdEligible: false,
        meta: {},
      });
    }

    postSeriesACohorts.push({
      id: "series-a-investor",
      label: `${scenario.seriesA.label} investors`,
      category: "final_round",
      shares: conversion.finalRoundShares,
      thresholdEligible: false,
      meta: {
        cohortType: "final-round",
        roundPrice: conversion.roundPrice,
      },
    });

    postSeriesAStage = buildStage(
      "Post-Series A",
      "After SAFE conversion, pool top-up, and new-money issuance.",
      postSeriesACohorts,
    );

    seriesAResult = {
      roundPrice: conversion.roundPrice,
      topUpShares: conversion.topUpShares,
      targetPoolShares: conversion.targetPoolShares,
      finalRoundShares: conversion.finalRoundShares,
    };
  } catch (error) {
    errors.push(error.message);
  }

  const model = {
    errors,
    stages: {
      current: currentStage,
      preSeriesA: preSeriesAStage,
      postSeriesA: postSeriesAStage,
    },
    pricedResults,
    safeResults,
    seriesA: seriesAResult,
  };

  const waterfall = buildWaterfall(currentStage, preSeriesAStage, postSeriesAStage);
  const warnings = errors.length === 0 ? buildWarnings({ ...model, waterfall }, scenario) : [];
  const interpretation = buildInterpretation({ ...model, waterfall }, scenario, warnings);

  return {
    ...model,
    waterfall,
    warnings,
    interpretation,
    headlineMetrics: {
      founderPostOwnership: stageOwnershipByCategory(postSeriesAStage, "founder"),
      finalRoundOwnership: stageOwnershipById(postSeriesAStage, "series-a-investor"),
      safePreSeriesAOwnership: stageOwnershipByCategory(preSeriesAStage, "safe"),
      earlierPricedOwnership: stageOwnershipByCategory(preSeriesAStage, "investor"),
    },
  };
}
