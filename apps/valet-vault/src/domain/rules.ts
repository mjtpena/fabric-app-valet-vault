import {
  CHECKOUT_MIN,
  MAX_TTL,
  MIN_TTL,
  OVERSELL_CRIT,
  OVERSELL_WARN,
  PHANTOM_YIELD,
  SAFETY_Z,
  YIELD_WINDOW_MIN,
} from './config';
import type { CartHold, HoldChannel, StockLine } from '../model';

export type RiskLevel = 'ok' | 'warn' | 'critical';

export interface AtpBreakdown {
  sellable: number;
  webPool: number;
  marketplacePool: number;
  activeWebHolds: number;
  activeMarketplaceHolds: number;
  atpWeb: number;
  atpMarketplace: number;
  atpTotal: number;
}

export interface HoldYieldMetrics {
  converted: number;
  expired: number;
  total: number;
  yieldRate: number | null;
  isPhantomDemand: boolean;
  recommendedTtlMin: number | null;
}

export interface StockSnapshot {
  line: StockLine;
  atp: AtpBreakdown;
  activeHoldCount: number;
  activeHoldQty: number;
  soonestExpiryMs: number | null;
  adaptiveTtlWebMin: number;
  adaptiveTtlMarketplaceMin: number;
  lambda: number;
  oversellProb: number;
  risk: RiskLevel;
  recommendedSafety: number;
  safetyDelta: number;
  yieldMetrics: HoldYieldMetrics;
}

export function isHoldLive(hold: CartHold, nowMs: number): boolean {
  if (hold.status !== 'active') return false;
  return new Date(hold.expiresAt).getTime() > nowMs;
}

/**
 * Rule 1: Available to promise.
 * ATP_web = floor((onHand - safetyStock) * allocWebPct / 100) - sum(active web holds)
 * Marketplace pool is the complement of webPool from sellable = max(0, onHand - safetyStock).
 */
export function computeAtp(line: StockLine, holds: readonly CartHold[], nowMs: number): AtpBreakdown {
  const sellable = Math.max(0, line.onHand - line.safetyStock);
  const pct = Math.max(0, Math.min(100, line.allocWebPct));
  const webPool = Math.floor((sellable * pct) / 100);
  const marketplacePool = sellable - webPool;

  let activeWebHolds = 0;
  let activeMarketplaceHolds = 0;
  for (const h of holds) {
    if (h.stockId !== line.id) continue;
    if (!isHoldLive(h, nowMs)) continue;
    if (h.channel === 'web') activeWebHolds += h.qty;
    else activeMarketplaceHolds += h.qty;
  }

  const atpWeb = Math.max(0, webPool - activeWebHolds);
  const atpMarketplace = Math.max(0, marketplacePool - activeMarketplaceHolds);

  return {
    sellable,
    webPool,
    marketplacePool,
    activeWebHolds,
    activeMarketplaceHolds,
    atpWeb,
    atpMarketplace,
    atpTotal: atpWeb + atpMarketplace,
  };
}

/**
 * Rule 2: Adaptive hold time.
 * ttl = clamp(baseHoldMin * ATP / (demandPerMin * baseHoldMin), MIN_TTL, MAX_TTL)
 */
export function computeAdaptiveTtl(baseHoldMin: number, atp: number, demandPerMin: number): number {
  const expectedDemand = demandPerMin * baseHoldMin;
  if (expectedDemand <= 0) {
    return clamp(baseHoldMin, MIN_TTL, MAX_TTL);
  }
  const raw = (baseHoldMin * Math.max(0, atp)) / expectedDemand;
  return clamp(Math.round(raw * 10) / 10, MIN_TTL, MAX_TTL);
}

/**
 * Rule 3: Customer cap & single active hold check.
 */
export function findActiveCustomerHold(
  holds: readonly CartHold[],
  stockId: string,
  customerRef: string,
  nowMs: number,
): CartHold | undefined {
  const norm = customerRef.trim().toLowerCase();
  return holds.find(
    (h) => h.stockId === stockId && h.customerRef.trim().toLowerCase() === norm && isHoldLive(h, nowMs),
  );
}

/**
 * Rule 4: Poisson tail P(N > atp) = 1 - CDF(atp; lambda).
 * Computed iteratively in log-safe / recurrence form for stability.
 */
export function poissonCdf(k: number, lambda: number): number {
  if (k < 0) return 0;
  if (lambda <= 0) return 1;
  const maxK = Math.floor(k);
  let term = Math.exp(-lambda);
  let sum = term;
  for (let i = 1; i <= maxK; i++) {
    term = (term * lambda) / i;
    sum += term;
    if (sum >= 1) return 1;
  }
  return Math.min(1, Math.max(0, sum));
}

export function computeOversellProbability(atp: number, demandPerMin: number, checkoutMin = CHECKOUT_MIN): number {
  const lambda = Math.max(0, demandPerMin) * Math.max(0, checkoutMin);
  if (lambda <= 0) return 0;
  if (atp <= 0) return 1 - Math.exp(-lambda);
  return Math.max(0, Math.min(1, 1 - poissonCdf(Math.floor(atp), lambda)));
}

export function classifyOversellRisk(prob: number): RiskLevel {
  if (prob > OVERSELL_CRIT) return 'critical';
  if (prob > OVERSELL_WARN) return 'warn';
  return 'ok';
}

/**
 * Rule 5a: Recommended safety stock from demand variability and replenishment lead time.
 * ceil(SAFETY_Z * demandStdPerMin * sqrt(leadMin))
 */
export function computeRecommendedSafetyStock(demandStdPerMin: number, leadMin: number): number {
  if (demandStdPerMin <= 0 || leadMin <= 0) return 0;
  return Math.ceil(SAFETY_Z * demandStdPerMin * Math.sqrt(leadMin));
}

/**
 * Rule 5b: Hold yield over the last hour.
 * converted / (converted + expired) < PHANTOM_YIELD flags phantom demand.
 */
export function computeHoldYield(
  stockId: string,
  holds: readonly CartHold[],
  nowMs: number,
  windowMin = YIELD_WINDOW_MIN,
): HoldYieldMetrics {
  const cutoffMs = nowMs - windowMin * 60_000;
  let converted = 0;
  let expired = 0;
  for (const h of holds) {
    if (h.stockId !== stockId) continue;
    const t = new Date(h.expiresAt).getTime();
    if (t < cutoffMs) continue;
    if (h.status === 'converted') converted += 1;
    else if (h.status === 'expired') expired += 1;
  }
  const total = converted + expired;
  if (total === 0) {
    return { converted, expired, total, yieldRate: null, isPhantomDemand: false, recommendedTtlMin: null };
  }
  const yieldRate = converted / total;
  const isPhantomDemand = yieldRate < PHANTOM_YIELD;
  return {
    converted,
    expired,
    total,
    yieldRate,
    isPhantomDemand,
    recommendedTtlMin: isPhantomDemand ? MIN_TTL : null,
  };
}

export function buildStockSnapshot(line: StockLine, holds: readonly CartHold[], nowMs: number): StockSnapshot {
  const atp = computeAtp(line, holds, nowMs);
  const liveHolds = holds.filter((h) => h.stockId === line.id && isHoldLive(h, nowMs));
  const activeHoldCount = liveHolds.length;
  const activeHoldQty = liveHolds.reduce((acc, h) => acc + h.qty, 0);
  let soonestExpiryMs: number | null = null;
  for (const h of liveHolds) {
    const ms = new Date(h.expiresAt).getTime() - nowMs;
    if (soonestExpiryMs === null || ms < soonestExpiryMs) soonestExpiryMs = ms;
  }
  const adaptiveTtlWebMin = computeAdaptiveTtl(line.baseHoldMin, atp.atpWeb, line.demandPerMin);
  const adaptiveTtlMarketplaceMin = computeAdaptiveTtl(line.baseHoldMin, atp.atpMarketplace, line.demandPerMin);
  const lambda = line.demandPerMin * CHECKOUT_MIN;
  const oversellProb = computeOversellProbability(atp.atpTotal, line.demandPerMin);
  const risk = classifyOversellRisk(oversellProb);
  const recommendedSafety = computeRecommendedSafetyStock(line.demandStdPerMin, line.leadMin);
  const safetyDelta = recommendedSafety - line.safetyStock;
  const yieldMetrics = computeHoldYield(line.id, holds, nowMs);

  return {
    line,
    atp,
    activeHoldCount,
    activeHoldQty,
    soonestExpiryMs,
    adaptiveTtlWebMin,
    adaptiveTtlMarketplaceMin,
    lambda,
    oversellProb,
    risk,
    recommendedSafety,
    safetyDelta,
    yieldMetrics,
  };
}

export function channelAtp(atp: AtpBreakdown, channel: HoldChannel): number {
  return channel === 'web' ? atp.atpWeb : atp.atpMarketplace;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function formatPct(v: number): string {
  return `${(v * 100).toFixed(v >= 0.1 || v === 0 ? 1 : 2)}%`;
}

export function formatDurationMs(ms: number): string {
  if (ms <= 0) return '0:00';
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
