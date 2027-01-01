// Script de evaluación/calibración del detector de gangas.
// Mide precisión, falsos positivos y cobertura sobre los datos guardados en el almacén activo
// (Supabase si hay credenciales; datos semilla del modo demo si no).
// Escribe cada corrida en TELEMETRY.md y sale con código 1 si la precisión no llega a 0.5.

import { getConfig } from '../lib/config';
import { checkQuality } from '../lib/quality';
import {
  medianAndMadForModel,
  robustZScore,
  scoreOptionsFromConfig,
  type ModelStatsResult,
} from '../lib/scoring';
import { getStore } from '../lib/store';
import {
  CALIBRATION_TABLE_HEADER,
  appendTelemetryRows,
  buildRow,
} from '../src/scrapers/telemetry';
import type { Listing, PricePoint, Store } from '../lib/types';

const DAY_MS = 24 * 60 * 60 * 1000;
const PRECISION_TARGET = 0.5;

export interface ThresholdMetrics {
  threshold: number;
  flagged: number;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  falseNegatives: number;
  positives: number;
  precision: number;
  falsePositiveRate: number;
  coverage: number;
  samples: number;
}

export interface EvaluationReport {
  at: string;
  mode: string;
  models: number;
  samples: number;
  skippedNoStats: number;
  skippedQuality: number;
  defaultThreshold: number;
  precisionTarget: number;
  defaultMetrics: ThresholdMetrics;
  sweep: ThresholdMetrics[];
  recommendedThreshold: number;
}

interface Record_ {
  listing: Listing;
  stats: ModelStatsResult;
  truth: boolean;
}

export interface EvaluateOptions {
  thresholds?: number[];
  precisionTarget?: number;
  writeTelemetry?: boolean;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function metricsFor(records: Record_[], opts: ReturnType<typeof scoreOptionsFromConfig>, threshold: number): ThresholdMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const record of records) {
    const reputationOk =
      record.listing.sellerReputation !== null &&
      record.listing.sellerReputation >= opts.minSellerReputation;
    const z = robustZScore(record.stats.median, record.stats.mad, record.listing.price);
    const predicted = z >= threshold && reputationOk;
    if (predicted && record.truth) tp += 1;
    else if (predicted && !record.truth) fp += 1;
    else if (!predicted && record.truth) fn += 1;
    else tn += 1;
  }

  const flagged = tp + fp;
  const positives = tp + fn;
  const precision = flagged > 0 ? round4(tp / flagged) : 0;
  const falsePositiveRate = fp + tn > 0 ? round4(fp / (fp + tn)) : 0;
  const coverage = positives > 0 ? round4(tp / positives) : 0;

  return {
    threshold,
    flagged,
    truePositives: tp,
    falsePositives: fp,
    trueNegatives: tn,
    falseNegatives: fn,
    positives,
    precision,
    falsePositiveRate,
    coverage,
    samples: records.length,
  };
}

/** Evalúa el detector con el umbral por defecto y barre umbrales alternativos. */
export async function evaluateCalibration(
  store: Store,
  options: EvaluateOptions = {},
): Promise<EvaluationReport> {
  const cfg = getConfig();
  const scoringOpts = scoreOptionsFromConfig(cfg);
  const now = new Date();
  const sinceIso = new Date(now.getTime() - cfg.medianWindowDays * DAY_MS).toISOString();
  const precisionTarget = options.precisionTarget ?? PRECISION_TARGET;

  await store.ensureReady();
  const [points, listings] = await Promise.all([
    store.getRecentPricePoints(sinceIso),
    store.getListings({ limit: 2000, includeBought: false }),
  ]);

  const active = listings.filter((listing) => listing.status === 'active');
  const baseline: Listing[] = [];
  let skippedQuality = 0;
  for (const listing of active) {
    if (checkQuality(listing.title).allowed) baseline.push(listing);
    else skippedQuality += 1;
  }

  const statCache = new Map<string, ModelStatsResult | null>();
  const statsFor = (listing: Listing, cache: Map<string, ModelStatsResult | null>, allPoints: PricePoint[]) => {
    const key = `${listing.modelKey}|${listing.currency}|${listing.zone}`;
    if (!cache.has(key)) {
      cache.set(
        key,
        medianAndMadForModel(allPoints, listing.modelKey, listing.currency, listing.zone, sinceIso),
      );
    }
    return cache.get(key) ?? null;
  };

  const records: Record_[] = [];
  let skippedNoStats = 0;
  for (const listing of baseline) {
    const stats = statsFor(listing, statCache, points);
    if (!stats || stats.sampleSize < scoringOpts.minModelObservations || stats.median <= 0) {
      skippedNoStats += 1;
      continue;
    }
    const reputationOk =
      listing.sellerReputation !== null && listing.sellerReputation >= scoringOpts.minSellerReputation;
    const discount = (stats.median - listing.price) / stats.median;
    // Etiqueta de verdad: descuento >= umbral de referencia (35%) y vendedor aceptable.
    const truth = discount >= scoringOpts.dealDiscountThreshold && reputationOk;
    records.push({ listing, stats, truth });
  }

  const defaultThreshold = cfg.dealZThreshold;
  const candidateThresholds = Array.from(
    new Set([...(options.thresholds ?? [1.0, 1.5, 2.0, 2.5, 3.0]), defaultThreshold]),
  ).sort((a, b) => a - b);

  const sweep = candidateThresholds.map((threshold) => metricsFor(records, scoringOpts, threshold));
  const defaultMetrics = metricsFor(records, scoringOpts, defaultThreshold);

  // Recomendación: entre los umbrales con precisión >= 0.8 (o >= objetivo si ninguno),
  // elige el de mayor cobertura; desempata por precisión, menor tasa de FP y mayor umbral.
  const strict = sweep.filter((metric) => metric.precision >= Math.max(precisionTarget, 0.8));
  const pool = strict.length > 0 ? strict : sweep.filter((metric) => metric.precision >= precisionTarget);
  const recommended =
    [...(pool.length > 0 ? pool : sweep)].sort(
      (a, b) =>
        b.coverage - a.coverage ||
        b.precision - a.precision ||
        a.falsePositiveRate - b.falsePositiveRate ||
        b.threshold - a.threshold,
    )[0]?.threshold ?? defaultThreshold;

  const models = new Set(records.map((record) => record.listing.modelKey)).size;
  const report: EvaluationReport = {
    at: new Date().toISOString(),
    mode: store.mode,
    models,
    samples: records.length,
    skippedNoStats,
    skippedQuality,
    defaultThreshold,
    precisionTarget,
    defaultMetrics,
    sweep,
    recommendedThreshold: recommended,
  };

  if (options.writeTelemetry !== false) {
    const row = buildRow([
      report.at,
      report.mode,
      report.models,
      report.defaultThreshold,
      report.defaultMetrics.precision.toFixed(3),
      report.defaultMetrics.falsePositives,
      report.defaultMetrics.falsePositiveRate.toFixed(3),
      report.defaultMetrics.coverage.toFixed(3),
      report.defaultMetrics.positives,
      report.defaultMetrics.flagged,
      report.defaultMetrics.truePositives,
      `recomendado z=${report.recommendedThreshold}; muestras=${report.samples}; sinStats=${report.skippedNoStats}; filtrados=${report.skippedQuality}`,
    ]);
    appendTelemetryRows('CALIBRATION_TELEMETRY', CALIBRATION_TABLE_HEADER, [row]);
    await store
      .setMeta('calibrationLast', JSON.stringify(report))
      .catch(() => undefined);
  }

  return report;
}

function printReport(report: EvaluationReport): void {
  console.log(
    `Calibración · modo=${report.mode} · modelos=${report.models} · muestras=${report.samples} ` +
      `(sin stats=${report.skippedNoStats}, filtrados por calidad=${report.skippedQuality})`,
  );
  console.log('umbral   marcados   TP   FP   precisión   tasa FP   cobertura');
  for (const metric of report.sweep) {
    console.log(
      `${metric.threshold.toFixed(2).padEnd(7)} ${String(metric.flagged).padEnd(10)} ${String(metric.truePositives).padEnd(4)} ` +
        `${String(metric.falsePositives).padEnd(4)} ${metric.precision.toFixed(3).padEnd(11)} ` +
        `${metric.falsePositiveRate.toFixed(3).padEnd(9)} ${metric.coverage.toFixed(3)}`,
    );
  }
  const dm = report.defaultMetrics;
  console.log(
    `Umbral por defecto (z=${report.defaultThreshold}): precisión=${dm.precision.toFixed(3)} · ` +
      `falsos positivos=${dm.falsePositives} (tasa ${dm.falsePositiveRate.toFixed(3)}) · ` +
      `cobertura=${dm.coverage.toFixed(3)} · positivos=${dm.positives} · marcados=${dm.flagged}`,
  );
  console.log(`Umbral recomendado para estos datos: z=${report.recommendedThreshold}`);
  console.log(
    `Gate precisión >= ${report.precisionTarget}: ${dm.precision >= report.precisionTarget ? 'OK' : 'FALLA'}`,
  );
}

async function main(): Promise<void> {
  const report = await evaluateCalibration(getStore());
  printReport(report);
  process.exitCode = report.defaultMetrics.precision >= report.precisionTarget ? 0 : 1;
}

if (process.argv[1] && process.argv[1].includes('evaluate-calibration')) {
  main().catch((error) => {
    console.error('Error en la evaluación:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
