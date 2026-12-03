import { round1 } from './utils.js';

const CATEGORIES = 20; // k in {0, 1, ..., 20}
const THRESHOLD_SPREAD = 6.0; // Ordered Andrich thresholds across [-3, +3] logits
const LAMBDA_THETA = 0.005;
const LAMBDA_ALPHA = 0.02;
const LAMBDA_DELTA = 0.02;
const MAX_ITERS = 60;
const CONVERGENCE_EPS = 1e-5;

// Precompute centered ordered Andrich thresholds tau_k (k = 1..M) and cumulative sums
const CUM_TAU = new Float64Array(CATEGORIES + 1);
CUM_TAU[0] = 0;
for (let k = 1; k <= CATEGORIES; k++) {
  const tauK = THRESHOLD_SPREAD * ((k - 0.5) / CATEGORIES - 0.5);
  CUM_TAU[k] = CUM_TAU[k - 1] + tauK;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Evaluate Rating Scale Model expected category E[X | eta] and Fisher information V[X | eta]
 * using log-sum-exp stabilization.
 */
function evalRsmMoments(eta) {
  let maxLog = -Infinity;
  const logW = new Float64Array(CATEGORIES + 1);
  for (let k = 0; k <= CATEGORIES; k++) {
    const lv = k * eta - CUM_TAU[k];
    logW[k] = lv;
    if (lv > maxLog) maxLog = lv;
  }

  let sumW = 0;
  let sumKW = 0;
  let sumK2W = 0;
  for (let k = 0; k <= CATEGORIES; k++) {
    const w = Math.exp(logW[k] - maxLog);
    sumW += w;
    sumKW += k * w;
    sumK2W += k * k * w;
  }

  const mean = sumKW / sumW;
  const variance = Math.max(1e-9, sumK2W / sumW - mean * mean);
  return { mean, variance };
}

function expectedScore100(eta) {
  const { mean } = evalRsmMoments(eta);
  return clamp((mean / CATEGORIES) * 100, 0, 100);
}

/**
 * Invert continuous category score x in (0, M) to raw logit eta via binary search.
 */
function scoreToLogit(score100) {
  const targetX = clamp((score100 / 100) * CATEGORIES, 0.01, CATEGORIES - 0.01);
  let lo = -8.0;
  let hi = 8.0;
  for (let iter = 0; iter < 40; iter++) {
    const mid = (lo + hi) * 0.5;
    const { mean } = evalRsmMoments(mid);
    if (mean < targetX) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

/**
 * Many-Facet Rasch Model (Linacre MFRM-RSM) over 3 facets:
 *   Facet 1: Candidate ability theta_n
 *   Facet 2: Rater / Interviewer severity alpha_j (sum-to-zero centered; >0 = strict, <0 = lenient)
 *   Facet 3: Criterion / Dimension difficulty delta_i (sum-to-zero centered)
 *
 * Returns bias-adjusted 0-100 Fair Scores per candidate & dimension, per-evaluation mapped totals,
 * and rater severity diagnostics.
 */
export function computeManyFacetRasch({ candidates = [], criteria = [], scores = {}, interviewers = {} } = {}) {
  const candIds = candidates.map((c) => c.id);
  const critIds = criteria.map((c) => c.id);
  const candIdxById = new Map(candIds.map((id, idx) => [id, idx]));
  const critIdxById = new Map(critIds.map((id, idx) => [id, idx]));

  const totalWeight = criteria.reduce((s, c) => s + Number(c.weight || 0), 0);
  const normWeights = criteria.map((c) =>
    totalWeight > 0 ? (criteria.length * Number(c.weight || 0)) / totalWeight : 1
  );

  // Collect all submitted rating observations
  const raterIds = [];
  const raterIdxById = new Map();
  const observations = [];
  const candHasObs = new Uint8Array(candIds.length);
  const raterObsCount = [];
  const critHasObs = new Uint8Array(critIds.length);

  for (const cand of candidates) {
    const cIdx = candIdxById.get(cand.id);
    const candScores = scores[cand.id] || {};
    for (const [intId, sc] of Object.entries(candScores)) {
      if (!sc || sc.status !== 'submitted' || !sc.dimensions) continue;
      let rIdx = raterIdxById.get(intId);
      if (rIdx === undefined) {
        rIdx = raterIds.length;
        raterIds.push(intId);
        raterIdxById.set(intId, rIdx);
        raterObsCount.push(0);
      }
      raterObsCount[rIdx] += 1;
      candHasObs[cIdx] = 1;

      for (let i = 0; i < criteria.length; i++) {
        const crit = criteria[i];
        const rawPct = Number(sc.dimensions[crit.id]);
        if (!Number.isFinite(rawPct)) continue;
        const pct = clamp(rawPct, 0, 100);
        critHasObs[i] = 1;
        observations.push({
          cIdx,
          rIdx,
          iIdx: i,
          x: (pct / 100) * CATEGORIES,
          w: normWeights[i]
        });
      }
    }
  }

  if (observations.length === 0 || criteria.length === 0) {
    return {
      candidateResults: {},
      raterSeverities: {},
      dimensionDifficulties: {},
      converged: true,
      iterations: 0
    };
  }

  const N = candIds.length;
  const J = raterIds.length;
  const I = critIds.length;

  const theta = new Float64Array(N);
  const alpha = new Float64Array(J);
  const delta = new Float64Array(I);

  let converged = false;
  let iterations = 0;

  for (let iter = 0; iter < MAX_ITERS; iter++) {
    iterations = iter + 1;
    let maxStep = 0;

    // 1. Update candidate abilities theta_n
    const gTheta = new Float64Array(N);
    const hTheta = new Float64Array(N);
    for (const obs of observations) {
      const eta = theta[obs.cIdx] - alpha[obs.rIdx] - delta[obs.iIdx];
      const { mean, variance } = evalRsmMoments(eta);
      gTheta[obs.cIdx] += obs.w * (obs.x - mean);
      hTheta[obs.cIdx] += obs.w * variance;
    }
    for (let n = 0; n < N; n++) {
      if (!candHasObs[n]) continue;
      const g = gTheta[n] - LAMBDA_THETA * theta[n];
      const h = hTheta[n] + LAMBDA_THETA;
      const step = clamp(g / h, -1.0, 1.0);
      theta[n] += step;
      if (Math.abs(step) > maxStep) maxStep = Math.abs(step);
    }

    // 2. Update rater severities alpha_j (centered sum-to-zero)
    if (J > 1) {
      const gAlpha = new Float64Array(J);
      const hAlpha = new Float64Array(J);
      for (const obs of observations) {
        const eta = theta[obs.cIdx] - alpha[obs.rIdx] - delta[obs.iIdx];
        const { mean, variance } = evalRsmMoments(eta);
        gAlpha[obs.rIdx] -= obs.w * (obs.x - mean);
        hAlpha[obs.rIdx] += obs.w * variance;
      }
      let sumAlpha = 0;
      for (let j = 0; j < J; j++) {
        const g = gAlpha[j] - LAMBDA_ALPHA * alpha[j];
        const h = hAlpha[j] + LAMBDA_ALPHA;
        const step = clamp(g / h, -1.0, 1.0);
        alpha[j] += step;
        sumAlpha += alpha[j];
        if (Math.abs(step) > maxStep) maxStep = Math.abs(step);
      }
      const meanAlpha = sumAlpha / J;
      for (let j = 0; j < J; j++) {
        alpha[j] -= meanAlpha;
      }
    }

    // 3. Update criterion difficulties delta_i (centered sum-to-zero)
    if (I > 1) {
      const gDelta = new Float64Array(I);
      const hDelta = new Float64Array(I);
      for (const obs of observations) {
        const eta = theta[obs.cIdx] - alpha[obs.rIdx] - delta[obs.iIdx];
        const { mean, variance } = evalRsmMoments(eta);
        gDelta[obs.iIdx] -= obs.w * (obs.x - mean);
        hDelta[obs.iIdx] += obs.w * variance;
      }
      let sumDelta = 0;
      let activeCritCount = 0;
      for (let i = 0; i < I; i++) {
        if (!critHasObs[i]) continue;
        const g = gDelta[i] - LAMBDA_DELTA * delta[i];
        const h = hDelta[i] + LAMBDA_DELTA;
        const step = clamp(g / h, -1.0, 1.0);
        delta[i] += step;
        sumDelta += delta[i];
        activeCritCount += 1;
        if (Math.abs(step) > maxStep) maxStep = Math.abs(step);
      }
      if (activeCritCount > 0) {
        const meanDelta = sumDelta / activeCritCount;
        for (let i = 0; i < I; i++) {
          if (critHasObs[i]) delta[i] -= meanDelta;
        }
      }
    }

    if (maxStep < CONVERGENCE_EPS) {
      converged = true;
      break;
    }
  }

  // Compute Fair Average Scores (alpha = 0) and per-evaluation bias-adjusted totals
  const candidateResults = {};
  for (let n = 0; n < N; n++) {
    if (!candHasObs[n]) continue;
    const candId = candIds[n];
    const fairDimensionAverages = {};
    let weightedFairSum = 0;
    let weightSum = 0;

    for (let i = 0; i < I; i++) {
      const crit = criteria[i];
      const fairDim = round1(expectedScore100(theta[n] - delta[i]));
      fairDimensionAverages[crit.id] = fairDim;
      weightedFairSum += fairDim * Number(crit.weight || 0);
      weightSum += Number(crit.weight || 0);
    }

    const fairScore = weightSum > 0 ? round1(weightedFairSum / weightSum) : 0;

    // Bias-adjusted 100-point total & per-dimension scores for each rater's evaluation of this candidate
    const mappedEvalTotals = {};
    const mappedEvalDimensions = {};
    const candScores = scores[candId] || {};
    for (const [intId, sc] of Object.entries(candScores)) {
      if (!sc || sc.status !== 'submitted' || !sc.dimensions) continue;
      const rIdx = raterIdxById.get(intId);
      const raterAlpha = rIdx !== undefined ? alpha[rIdx] : 0;
      let adjWeightedSum = 0;
      let adjWeightSum = 0;
      const adjDims = {};
      for (let i = 0; i < I; i++) {
        const crit = criteria[i];
        const pct = clamp(Number(sc.dimensions[crit.id] ?? 0), 0, 100);
        const rawEta = scoreToLogit(pct);
        const adjScore = expectedScore100(rawEta + raterAlpha);
        adjDims[crit.id] = round1(adjScore);
        adjWeightedSum += adjScore * Number(crit.weight || 0);
        adjWeightSum += Number(crit.weight || 0);
      }
      mappedEvalTotals[intId] = adjWeightSum > 0 ? round1(adjWeightedSum / adjWeightSum) : sc.weightedTotal;
      mappedEvalDimensions[intId] = adjDims;
    }

    candidateResults[candId] = {
      theta: Math.round(theta[n] * 1000) / 1000,
      fairScore,
      fairDimensionAverages,
      mappedEvalTotals,
      mappedEvalDimensions
    };
  }

  const raterSeverities = {};
  for (let j = 0; j < J; j++) {
    const intId = raterIds[j];
    const sev = Math.round(alpha[j] * 100) / 100;
    const label = sev >= 0.12 ? '偏严' : sev <= -0.12 ? '偏松' : '适中';
    const info = interviewers[intId];
    raterSeverities[intId] = {
      interviewerId: intId,
      name: info?.name || '未知面试官',
      avatarUrl: info?.avatarUrl || null,
      severityLogit: sev,
      label,
      count: raterObsCount[j]
    };
  }

  const dimensionDifficulties = {};
  for (let i = 0; i < I; i++) {
    dimensionDifficulties[critIds[i]] = Math.round(delta[i] * 100) / 100;
  }

  return {
    candidateResults,
    raterSeverities,
    dimensionDifficulties,
    converged,
    iterations
  };
}
