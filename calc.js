'use strict';

// Denmark Share Income Tax (Aktieindkomstskat: 27% / 42%, doubled for spouses)
// vs Aktiesparekonto (ASK: 17% lagerbeskatning, deposit cap).
// All monetary amounts are represented in integer øre (1 DKK = 100 øre) for zero rounding drift.

const LAW_META = Object.freeze({
  region: 'DK',
  taxYear: '2025-2026',
  effectiveFrom: '2025-01-01',
  reviewDue: '2026-12-31',
  authority: 'Skattestyrelsen (skat.dk)',
  officialUrl: 'https://skat.dk/borger/aktier-og-andre-vaerdipapirer/aktiesparekonto'
});

const TAX_YEAR_RULES = Object.freeze({
  '2025': Object.freeze({
    year: '2025',
    askRatePct: 17,
    askCapOre: 16_620_000,                  // 166.200,00 DKK
    lowRatePct: 27,
    highRatePct: 42,
    progressionLimitSingleOre: 6_750_000,   // 67.500,00 DKK
    progressionLimitMarriedOre: 13_500_000  // 135.000,00 DKK
  }),
  '2026': Object.freeze({
    year: '2026',
    askRatePct: 17,
    askCapOre: 17_420_000,                  // 174.200,00 DKK
    lowRatePct: 27,
    highRatePct: 42,
    progressionLimitSingleOre: 7_940_000,   // 79.400,00 DKK
    progressionLimitMarriedOre: 15_880_000  // 158.800,00 DKK
  })
});

const MAX_ORE = 10_000_000_000; // 100,000,000.00 DKK
const MAX_RETURN_BPS = 5000;     // 50.00%
const MIN_RETURN_BPS = -5000;    // -50.00%
const MAX_YEARS = 30;

function parseIsoUtcMs(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function isLawReviewDue(nowInput = new Date()) {
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput);
  if (Number.isNaN(now.getTime())) return false;
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dueUtcMs = parseIsoUtcMs(LAW_META.reviewDue);
  if (!Number.isFinite(dueUtcMs)) return false;
  return todayUtcMs > dueUtcMs;
}

function clampOre(val, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_ORE, Math.max(0, Math.round(n)));
}

function parseDkkToOre(raw) {
  if (typeof raw === 'number') return clampOre(raw * 100, 0);
  const cleaned = String(raw ?? '').replace(/(?:kr\.?|dkk|\s)/gi, '').trim();
  if (!cleaned) return 0;
  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');
  let normalized = cleaned;
  if (lastComma > lastDot && lastDot !== -1) {
    // e.g. 67.500,50 (Danish format)
    normalized = cleaned.replaceAll('.', '').replace(',', '.');
  } else if (lastDot > lastComma && lastComma !== -1) {
    // e.g. 67,500.50 (English format)
    normalized = cleaned.replaceAll(',', '');
  } else if (lastComma !== -1) {
    // Only commas: 174,200 (thousands) vs 67500,50 (decimal)
    normalized = /^\d{1,3}(,\d{3})+$/.test(cleaned)
      ? cleaned.replaceAll(',', '')
      : cleaned.replace(',', '.');
  } else if (lastDot !== -1) {
    // Only dots: 166.200 (Danish thousands) vs 67500.50 (decimal)
    normalized = /^\d{1,3}(\.\d{3})+$/.test(cleaned)
      ? cleaned.replaceAll('.', '')
      : cleaned;
  }
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num < 0) return 0;
  return clampOre(num * 100, 0);
}

function clampReturnBps(val, fallback = 800) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_RETURN_BPS, Math.max(MIN_RETURN_BPS, Math.round(n)));
}

function clampYears(val, fallback = 10) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_YEARS, Math.max(1, Math.round(n)));
}

function normalizeConfig(input = {}) {
  const taxYear = Object.hasOwn(TAX_YEAR_RULES, String(input.taxYear)) ? String(input.taxYear) : '2026';
  const married = Boolean(input.married);
  const principalOre = clampOre(input.principalOre, 15_000_000); // 150,000 DKK default
  const returnBps = clampReturnBps(input.returnBps, 800);        // 8.00%
  const years = clampYears(input.years, 10);
  const otherIncomeOre = clampOre(input.otherIncomeOre, 0);
  const usedAskOre = clampOre(input.usedAskOre, 0);
  const frieMode = input.frieMode === 'lager' ? 'lager' : 'realisation';
  return {
    taxYear,
    married,
    principalOre,
    returnBps,
    years,
    otherIncomeOre,
    usedAskOre,
    frieMode
  };
}

function calculateFrieShareTax(gainOre, taxYear = '2026', married = false, existingShareIncomeOre = 0) {
  const rules = TAX_YEAR_RULES[Object.hasOwn(TAX_YEAR_RULES, String(taxYear)) ? String(taxYear) : '2026'];
  const limitOre = married ? rules.progressionLimitMarriedOre : rules.progressionLimitSingleOre;
  const gain = Math.round(Number(gainOre) || 0);
  const existing = Math.max(0, Math.round(Number(existingShareIncomeOre) || 0));

  if (gain <= 0) {
    return {
      limitOre,
      remainingLowBracketOre: Math.max(0, limitOre - existing),
      lowBaseOre: 0,
      highBaseOre: 0,
      lowTaxOre: 0,
      highTaxOre: 0,
      totalTaxOre: 0,
      netGainOre: gain,
      effectiveRatePct: 0
    };
  }

  const remainingLowBracketOre = Math.max(0, limitOre - existing);
  const lowBaseOre = Math.min(gain, remainingLowBracketOre);
  const highBaseOre = gain - lowBaseOre;
  const lowTaxOre = Math.round((lowBaseOre * rules.lowRatePct) / 100);
  const highTaxOre = Math.round((highBaseOre * rules.highRatePct) / 100);
  const totalTaxOre = lowTaxOre + highTaxOre;
  const netGainOre = gain - totalTaxOre;

  return {
    limitOre,
    remainingLowBracketOre,
    lowBaseOre,
    highBaseOre,
    lowTaxOre,
    highTaxOre,
    totalTaxOre,
    netGainOre,
    effectiveRatePct: gain > 0 ? (totalTaxOre / gain) * 100 : 0
  };
}

function calculateAskTax(gainOre, taxYear = '2026') {
  const rules = TAX_YEAR_RULES[Object.hasOwn(TAX_YEAR_RULES, String(taxYear)) ? String(taxYear) : '2026'];
  const gain = Math.round(Number(gainOre) || 0);
  if (gain <= 0) {
    return { taxOre: 0, netGainOre: gain, effectiveRatePct: 0 };
  }
  const taxOre = Math.round((gain * rules.askRatePct) / 100);
  return {
    taxOre,
    netGainOre: gain - taxOre,
    effectiveRatePct: (taxOre / gain) * 100
  };
}

function simulateComparison(rawInput = {}) {
  const cfg = normalizeConfig(rawInput);
  const rules = TAX_YEAR_RULES[cfg.taxYear];
  const remainingAskCapOre = Math.max(0, rules.askCapOre - cfg.usedAskOre);
  const askAllocatedOre = Math.min(cfg.principalOre, remainingAskCapOre);
  const overflowFrieOre = cfg.principalOre - askAllocatedOre;
  const progressionLimitOre = cfg.married ? rules.progressionLimitMarriedOre : rules.progressionLimitSingleOre;
  const rate = cfg.returnBps / 10_000;

  // Strategy A: Max ASK (17% annual lagerbeskatning) + Overflow in Frie Midler
  let askBalOre = askAllocatedOre;
  let askCarryLossOre = 0; // ASK negative returns carry forward inside ASK
  let askCumulativeTaxOre = 0;

  let overBalOre = overflowFrieOre;
  let overCostBasisOre = overflowFrieOre;
  let overLagerCarryLossOre = 0;
  let overCumulativeLagerTaxOre = 0;

  // Strategy B: 100% Frie Midler
  let allFrieBalOre = cfg.principalOre;
  const allFrieCostBasisOre = cfg.principalOre;
  let allFrieLagerCarryLossOre = 0;
  let allFrieCumulativeLagerTaxOre = 0;
  let allFrieCumulativeLowTaxOre = 0;
  let allFrieCumulativeHighTaxOre = 0;
  let allFrieLastTaxableGainOre = 0;

  // Pre-tax benchmark
  let grossBalOre = cfg.principalOre;

  const schedule = [];
  let oneYear = null;

  for (let y = 1; y <= cfg.years; y++) {
    grossBalOre = Math.max(0, Math.round(grossBalOre * (1 + rate)));

    // 1) ASK portion (annual lagerbeskatning at 17%, loss carryforward)
    const askBeforeReturnOre = askBalOre;
    const askYearGrossGainOre = Math.round(askBeforeReturnOre * rate);
    let askYearTaxOre = 0;
    if (askYearGrossGainOre >= 0) {
      const taxableAskOre = Math.max(0, askYearGrossGainOre - askCarryLossOre);
      askCarryLossOre = Math.max(0, askCarryLossOre - askYearGrossGainOre);
      askYearTaxOre = Math.round((taxableAskOre * rules.askRatePct) / 100);
    } else {
      askCarryLossOre += Math.abs(askYearGrossGainOre);
    }
    askBalOre = Math.max(0, askBeforeReturnOre + askYearGrossGainOre - askYearTaxOre);
    askCumulativeTaxOre += askYearTaxOre;

    // 2) Overflow Frie portion (if principal > remainingAskCap)
    const overBeforeOre = overBalOre;
    const overYearGainOre = Math.round(overBeforeOre * rate);
    let overYearLagerTaxOre = 0;
    if (cfg.frieMode === 'lager' && overBalOre > 0) {
      if (overYearGainOre >= 0) {
        const taxableOverOre = Math.max(0, overYearGainOre - overLagerCarryLossOre);
        overLagerCarryLossOre = Math.max(0, overLagerCarryLossOre - overYearGainOre);
        overYearLagerTaxOre = calculateFrieShareTax(taxableOverOre, cfg.taxYear, cfg.married, cfg.otherIncomeOre).totalTaxOre;
      } else {
        overLagerCarryLossOre += Math.abs(overYearGainOre);
      }
      overBalOre = Math.max(0, overBeforeOre + overYearGainOre - overYearLagerTaxOre);
      overCumulativeLagerTaxOre += overYearLagerTaxOre;
    } else {
      overBalOre = Math.max(0, overBeforeOre + overYearGainOre);
    }

    // Strategy A exit snapshot at year y
    let stratAExitTaxOre = 0;
    let stratAExitLowTaxOre = 0;
    let stratAExitHighTaxOre = 0;
    if (cfg.frieMode === 'realisation' && overflowFrieOre > 0) {
      const overGain = overBalOre - overCostBasisOre;
      const taxInfo = calculateFrieShareTax(overGain, cfg.taxYear, cfg.married, cfg.otherIncomeOre);
      stratAExitTaxOre = taxInfo.totalTaxOre;
      stratAExitLowTaxOre = taxInfo.lowTaxOre;
      stratAExitHighTaxOre = taxInfo.highTaxOre;
    }
    const stratAFinalNetOre = askBalOre + (overBalOre - stratAExitTaxOre);
    const stratATotalTaxOre = askCumulativeTaxOre + overCumulativeLagerTaxOre + stratAExitTaxOre;

    // 3) All-Frie Strategy B
    const allBeforeOre = allFrieBalOre;
    const allYearGainOre = Math.round(allBeforeOre * rate);
    let allYearLagerTaxOre = 0;
    let allYearLagerLowTaxOre = 0;
    let allYearLagerHighTaxOre = 0;
    if (cfg.frieMode === 'lager') {
      if (allYearGainOre >= 0) {
        const taxableAllOre = Math.max(0, allYearGainOre - allFrieLagerCarryLossOre);
        allFrieLagerCarryLossOre = Math.max(0, allFrieLagerCarryLossOre - allYearGainOre);
        allFrieLastTaxableGainOre = taxableAllOre;
        const taxInfo = calculateFrieShareTax(taxableAllOre, cfg.taxYear, cfg.married, cfg.otherIncomeOre);
        allYearLagerTaxOre = taxInfo.totalTaxOre;
        allYearLagerLowTaxOre = taxInfo.lowTaxOre;
        allYearLagerHighTaxOre = taxInfo.highTaxOre;
      } else {
        allFrieLagerCarryLossOre += Math.abs(allYearGainOre);
        allFrieLastTaxableGainOre = 0;
      }
      allFrieBalOre = Math.max(0, allBeforeOre + allYearGainOre - allYearLagerTaxOre);
      allFrieCumulativeLagerTaxOre += allYearLagerTaxOre;
      allFrieCumulativeLowTaxOre += allYearLagerLowTaxOre;
      allFrieCumulativeHighTaxOre += allYearLagerHighTaxOre;
    } else {
      allFrieBalOre = Math.max(0, allBeforeOre + allYearGainOre);
    }

    let stratBExitInfo = {
      lowBaseOre: 0,
      highBaseOre: 0,
      lowTaxOre: 0,
      highTaxOre: 0,
      totalTaxOre: 0
    };
    if (cfg.frieMode === 'realisation') {
      const totalGain = allFrieBalOre - allFrieCostBasisOre;
      stratBExitInfo = calculateFrieShareTax(totalGain, cfg.taxYear, cfg.married, cfg.otherIncomeOre);
    }
    const stratBFinalNetOre = allFrieBalOre - stratBExitInfo.totalTaxOre;
    const stratBTotalTaxOre = allFrieCumulativeLagerTaxOre + stratBExitInfo.totalTaxOre;

    const advantageAskOre = stratAFinalNetOre - stratBFinalNetOre;

    const row = {
      year: y,
      grossFinalOre: grossBalOre,
      askStrategyNetOre: stratAFinalNetOre,
      askStrategyTaxOre: stratATotalTaxOre,
      askBucketNetOre: askBalOre,
      askBucketTaxOre: askCumulativeTaxOre,
      overflowBucketNetOre: overBalOre - stratAExitTaxOre,
      overflowBucketTaxOre: overCumulativeLagerTaxOre + stratAExitTaxOre,
      frieStrategyNetOre: stratBFinalNetOre,
      frieStrategyTaxOre: stratBTotalTaxOre,
      frieLowTaxOre: cfg.frieMode === 'realisation' ? stratBExitInfo.lowTaxOre : allFrieCumulativeLowTaxOre,
      frieHighTaxOre: cfg.frieMode === 'realisation' ? stratBExitInfo.highTaxOre : allFrieCumulativeHighTaxOre,
      frieLowBaseOre: stratBExitInfo.lowBaseOre,
      frieHighBaseOre: stratBExitInfo.highBaseOre,
      frieBracketBaseOre: cfg.frieMode === 'realisation' ? Math.max(0, allFrieBalOre - allFrieCostBasisOre) : allFrieLastTaxableGainOre,
      overflowLowTaxOre: stratAExitLowTaxOre,
      overflowHighTaxOre: stratAExitHighTaxOre,
      advantageAskOre
    };
    schedule.push(row);

    if (y === 1) {
      const year1GrossGainOre = grossBalOre - cfg.principalOre;
      const askOneYear = calculateAskTax(year1GrossGainOre, cfg.taxYear);
      const frieOneYear = calculateFrieShareTax(year1GrossGainOre, cfg.taxYear, cfg.married, cfg.otherIncomeOre);
      oneYear = {
        grossGainOre: year1GrossGainOre,
        askTaxOre: askOneYear.taxOre,
        askNetGainOre: askOneYear.netGainOre,
        askEffectivePct: askOneYear.effectiveRatePct,
        frieTaxOre: frieOneYear.totalTaxOre,
        frieLowBaseOre: frieOneYear.lowBaseOre,
        frieHighBaseOre: frieOneYear.highBaseOre,
        frieLowTaxOre: frieOneYear.lowTaxOre,
        frieHighTaxOre: frieOneYear.highTaxOre,
        frieNetGainOre: frieOneYear.netGainOre,
        frieEffectivePct: frieOneYear.effectiveRatePct,
        advantageAskOre: askOneYear.netGainOre - frieOneYear.netGainOre
      };
    }
  }

  const finalRow = schedule[schedule.length - 1];
  const grossGainOre = finalRow.grossFinalOre - cfg.principalOre;
  const askNetGainOre = finalRow.askStrategyNetOre - cfg.principalOre;
  const frieNetGainOre = finalRow.frieStrategyNetOre - cfg.principalOre;

  let winner = 'tie';
  if (finalRow.advantageAskOre > 0) winner = 'ask';
  else if (finalRow.advantageAskOre < 0) winner = 'frie';

  const askEffectiveOnGainPct = grossGainOre > 0
    ? ((grossGainOre - askNetGainOre) / grossGainOre) * 100
    : 0;
  const frieEffectiveOnGainPct = grossGainOre > 0
    ? ((grossGainOre - frieNetGainOre) / grossGainOre) * 100
    : 0;

  return {
    lawMeta: LAW_META,
    reviewDue: isLawReviewDue(),
    config: cfg,
    rules,
    progressionLimitOre,
    askCapOre: rules.askCapOre,
    remainingAskCapOre,
    askAllocatedOre,
    overflowFrieOre,
    hasOverflow: overflowFrieOre > 0,
    oneYear,
    horizon: {
      years: cfg.years,
      grossFinalOre: finalRow.grossFinalOre,
      grossGainOre,
      askStrategyNetOre: finalRow.askStrategyNetOre,
      askStrategyTaxOre: finalRow.askStrategyTaxOre,
      askNetGainOre,
      askBucketNetOre: finalRow.askBucketNetOre,
      askBucketTaxOre: finalRow.askBucketTaxOre,
      overflowBucketNetOre: finalRow.overflowBucketNetOre,
      overflowBucketTaxOre: finalRow.overflowBucketTaxOre,
      askEffectiveOnGainPct,
      frieStrategyNetOre: finalRow.frieStrategyNetOre,
      frieStrategyTaxOre: finalRow.frieStrategyTaxOre,
      frieNetGainOre,
      frieLowTaxOre: finalRow.frieLowTaxOre,
      frieHighTaxOre: finalRow.frieHighTaxOre,
      frieLowBaseOre: finalRow.frieLowBaseOre,
      frieHighBaseOre: finalRow.frieHighBaseOre,
      frieBracketBaseOre: finalRow.frieBracketBaseOre,
      frieEffectiveOnGainPct,
      advantageAskOre: finalRow.advantageAskOre,
      winner
    },
    schedule
  };
}

if (typeof module !== 'undefined') {
  module.exports = {
    LAW_META,
    TAX_YEAR_RULES,
    MAX_ORE,
    parseIsoUtcMs,
    isLawReviewDue,
    clampOre,
    parseDkkToOre,
    clampReturnBps,
    clampYears,
    normalizeConfig,
    calculateFrieShareTax,
    calculateAskTax,
    simulateComparison
  };
}
