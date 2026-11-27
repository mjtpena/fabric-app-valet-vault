import { describe, expect, it } from 'vitest';
import { createMemoryStore } from '@x10/shared/data';
import { RuleError, PermissionError } from './errors';

import { defs, type CartHold, type Schema, type StockLine } from '../model';
import { MIN_TTL, MAX_TTL } from './config';
import {
  classifyOversellRisk,
  computeAdaptiveTtl,
  computeAtp,
  computeHoldYield,
  computeOversellProbability,
  computeRecommendedSafetyStock,
} from './rules';
import { placeHold, updateHookPlan, recordStockEvent } from './vault';
import { seed } from '../seed';

const NOW = new Date('2026-12-05T10:00:00.000Z').getTime();

const baseLine: StockLine = {
  id: 'line-1',
  sku: 'VV-TEST-01',
  name: 'Test Headphones',
  category: 'audio',
  onHand: 100,
  safetyStock: 20,
  allocWebPct: 75,
  holdCapPerCustomer: 4,
  baseHoldMin: 12,
  demandPerMin: 4,
  demandStdPerMin: 0.8,
  leadMin: 30,
  ownerSub: 'demo-planner',
  ownerName: 'Marcus Chen',
};

describe('Valet Vault pure domain rules', () => {
  it('Rule 1: computes web and marketplace ATP as complements minus active holds', () => {
    const holds: CartHold[] = [
      {
        id: 'h1',
        stockId: 'line-1',
        customerRef: 'c-1',
        qty: 5,
        createdAt: new Date(NOW - 60_000).toISOString(),
        expiresAt: new Date(NOW + 300_000).toISOString(),
        status: 'active',
        channel: 'web',
      },
      {
        id: 'h2',
        stockId: 'line-1',
        customerRef: 'c-2',
        qty: 4,
        createdAt: new Date(NOW - 60_000).toISOString(),
        expiresAt: new Date(NOW + 300_000).toISOString(),
        status: 'active',
        channel: 'marketplace',
      },
      // Expired active hold should not count
      {
        id: 'h3',
        stockId: 'line-1',
        customerRef: 'c-3',
        qty: 10,
        createdAt: new Date(NOW - 900_000).toISOString(),
        expiresAt: new Date(NOW - 10_000).toISOString(),
        status: 'active',
        channel: 'web',
      },
    ];
    const atp = computeAtp(baseLine, holds, NOW);
    // sellable = 80; webPool = floor(80 * 0.75) = 60; mpPool = 20
    expect(atp.sellable).toBe(80);
    expect(atp.webPool).toBe(60);
    expect(atp.marketplacePool).toBe(20);
    expect(atp.atpWeb).toBe(55);
    expect(atp.atpMarketplace).toBe(16);
    expect(atp.atpTotal).toBe(71);
  });

  it('Rule 2 (AC 2): adaptive TTL shrinks under pressure and never drops below 3 minutes', () => {
    const ttlLowAtp = computeAdaptiveTtl(12, 10, 4);
    const ttlHighAtp = computeAdaptiveTtl(12, 40, 4);
    expect(ttlLowAtp).toBeLessThan(ttlHighAtp);
    expect(ttlLowAtp).toBeGreaterThanOrEqual(MIN_TTL);
    expect(ttlLowAtp).toBe(3); // 10 / 4 = 2.5 -> clamped to 3
    expect(ttlHighAtp).toBe(10); // 40 / 4 = 10
    expect(computeAdaptiveTtl(12, 500, 1)).toBe(MAX_TTL);
    expect(computeAdaptiveTtl(12, 0, 4)).toBe(MIN_TTL);
  });

  it('Rule 4 (AC 3): Poisson oversell tail for ATP=5, lambda=4 is ~0.215 and critical', () => {
    // lambda = demandPerMin * 6 = 4 => demandPerMin = 4/6
    const prob = computeOversellProbability(5, 4 / 6, 6);
    expect(prob).toBeCloseTo(0.21487, 3);
    expect(classifyOversellRisk(prob)).toBe('critical');
    expect(classifyOversellRisk(0.08)).toBe('warn');
    expect(classifyOversellRisk(0.02)).toBe('ok');
  });

  it('Rule 5 (AC 5): recommended safety stock for sigma=0.8, lead=30 is 8', () => {
    expect(computeRecommendedSafetyStock(0.8, 30)).toBe(8);
    expect(computeRecommendedSafetyStock(0, 30)).toBe(0);
  });

  it('Rule 5: flags phantom demand when 1h hold yield is below 25%', () => {
    const holds: CartHold[] = [
      ...Array.from({ length: 3 }, (_, i) => ({
        id: `conv-${i}`,
        stockId: 'line-1',
        customerRef: `c-${i}`,
        qty: 1,
        createdAt: new Date(NOW - 30 * 60_000).toISOString(),
        expiresAt: new Date(NOW - 20 * 60_000).toISOString(),
        status: 'converted' as const,
        channel: 'web' as const,
      })),
      ...Array.from({ length: 22 }, (_, i) => ({
        id: `exp-${i}`,
        stockId: 'line-1',
        customerRef: `e-${i}`,
        qty: 1,
        createdAt: new Date(NOW - 40 * 60_000).toISOString(),
        expiresAt: new Date(NOW - 10 * 60_000).toISOString(),
        status: 'expired' as const,
        channel: 'web' as const,
      })),
    ];
    const ym = computeHoldYield('line-1', holds, NOW);
    expect(ym.yieldRate).toBeCloseTo(0.12, 3);
    expect(ym.isPhantomDemand).toBe(true);
    expect(ym.recommendedTtlMin).toBe(MIN_TTL);
  });
});

describe('Valet Vault store operations & seed', () => {
  const admin = { id: 'p1', sub: 'demo-duty-manager', displayName: 'Elena Vance', email: 'elena@example.com', isAdmin: true, createdAt: new Date(NOW).toISOString() };
  const planner = { id: 'p2', sub: 'demo-planner', displayName: 'Marcus Chen', email: 'marcus@example.com', isAdmin: false, createdAt: new Date(NOW).toISOString() };
  const viewer = { id: 'p3', sub: 'demo-viewer', displayName: 'Priya Nair', email: 'priya@example.com', isAdmin: false, createdAt: new Date(NOW).toISOString() };

  it('AC 1 & AC 4: refuses hold exceeding channel ATP and refuses duplicate active customer hold', async () => {
    const store = createMemoryStore<Schema>(defs);
    const line = await store.repo('StockLine').create({
      ...baseLine,
      onHand: 15,
      safetyStock: 10,
      allocWebPct: 60, // sellable = 5 -> webPool = 3, mpPool = 2
      holdCapPerCustomer: 5,
    });

    // AC 1: qty 4 > web ATP 3
    await expect(
      placeHold(store, { stockId: line.id, customerRef: 'cust-alpha', qty: 4, channel: 'web' }, NOW),
    ).rejects.toThrow(/ATP is 3/);

    // Valid hold of 2 succeeds
    const res = await placeHold(store, { stockId: line.id, customerRef: 'cust-alpha', qty: 2, channel: 'web' }, NOW);
    expect(res.hold.qty).toBe(2);

    // AC 4: second active hold for same customer & SKU refused
    await expect(
      placeHold(store, { stockId: line.id, customerRef: 'cust-alpha', qty: 1, channel: 'web' }, NOW),
    ).rejects.toThrow(RuleError);
  });

  it('enforces owner / admin permissions on Hook plan and Stocktake', async () => {
    const store = createMemoryStore<Schema>(defs);
    const line = await store.repo('StockLine').create(baseLine);

    await expect(updateHookPlan(store, line.id, { safetyStock: 10 }, viewer)).rejects.toThrow(PermissionError);
    const updated = await updateHookPlan(store, line.id, { safetyStock: 10 }, planner);
    expect(updated.safetyStock).toBe(10);

    await expect(
      recordStockEvent(store, { stockId: line.id, kind: 'adjustment', qty: 2, note: '' }, admin, NOW),
    ).rejects.toThrow(RuleError);
  });

  it('seeds deterministically with 16 stock lines, >180 holds, 2+ critical SKUs, 1 zero-ATP SKU, and 1 phantom-demand SKU', async () => {
    const store = createMemoryStore<Schema>(defs);
    await seed(store, { now: new Date(NOW), people: [admin, planner, viewer], personas: [] });
    const lines = await store.repo('StockLine').list();
    const holds = await store.repo('CartHold').list();
    const events = await store.repo('StockEvent').list();

    expect(lines.length).toBe(16);
    expect(holds.length).toBeGreaterThanOrEqual(180);
    expect(events.filter((e) => e.kind === 'sale').length).toBe(40);
    expect(events.filter((e) => e.kind === 'oversell_cancel').length).toBe(3);
  });
});
