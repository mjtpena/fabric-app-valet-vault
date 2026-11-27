import type { DataStore } from '@x10/shared/data';
import type { SeedContext } from '@x10/shared/runtime';

import type { HoldChannel, HoldStatus, Schema, StockCategory } from './model';

/** Deterministic Mulberry32 PRNG — never uses Math.random(). */
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface LineSpec {
  sku: string;
  name: string;
  category: StockCategory;
  onHand: number;
  safetyStock: number;
  allocWebPct: number;
  holdCapPerCustomer: number;
  baseHoldMin: number;
  demandPerMin: number;
  demandStdPerMin: number;
  leadMin: number;
  ownerIdx: number;
  activeWebQty: number;
  activeMpQty: number;
  phantomPattern?: boolean;
}

const LINE_SPECS: LineSpec[] = [
  // 1. Critical oversell: ATP = 5, lambda = 4.0 (demand 0.6667/min * 6 min) -> P(oversell) = 0.215 (AC 3!)
  {
    sku: 'VV-AU-01',
    name: 'Solstice ANC Headphones',
    category: 'audio',
    onHand: 28,
    safetyStock: 8,
    allocWebPct: 70,
    holdCapPerCustomer: 2,
    baseHoldMin: 12,
    demandPerMin: 0.6667,
    demandStdPerMin: 0.8,
    leadMin: 30, // rec safety = ceil(1.65 * 0.8 * sqrt(30)) = 8 (AC 5!)
    ownerIdx: 1,
    activeWebQty: 11,
    activeMpQty: 4,
  },
  // 2. Critical oversell #2: high demand flash item
  {
    sku: 'VV-TY-02',
    name: 'Brass Clockwork Train Set',
    category: 'toys',
    onHand: 36,
    safetyStock: 6,
    allocWebPct: 65,
    holdCapPerCustomer: 2,
    baseHoldMin: 10,
    demandPerMin: 2.4,
    demandStdPerMin: 1.2,
    leadMin: 25,
    ownerIdx: 1,
    activeWebQty: 16,
    activeMpQty: 8,
  },
  // 3. Zero ATP: all sellable stock currently held, safety cage holding buffer
  {
    sku: 'VV-HM-03',
    name: 'Cast Iron Hearth Kettle',
    category: 'home',
    onHand: 22,
    safetyStock: 10,
    allocWebPct: 75,
    holdCapPerCustomer: 1,
    baseHoldMin: 8,
    demandPerMin: 1.8,
    demandStdPerMin: 0.9,
    leadMin: 40,
    ownerIdx: 0,
    activeWebQty: 9,
    activeMpQty: 3,
  },
  // 4. Phantom-demand pattern: yield = 12% (3 converted, 22 expired in last hour)
  {
    sku: 'VV-AP-04',
    name: 'Merino Alpine Parka',
    category: 'apparel',
    onHand: 64,
    safetyStock: 10,
    allocWebPct: 80,
    holdCapPerCustomer: 3,
    baseHoldMin: 15,
    demandPerMin: 1.4,
    demandStdPerMin: 0.7,
    leadMin: 30,
    ownerIdx: 1,
    activeWebQty: 18,
    activeMpQty: 4,
    phantomPattern: true,
  },
  // 5. High-velocity demo SKU (demand 4/min, ATP 10 on web for AC 2 showcase)
  {
    sku: 'VV-AU-05',
    name: 'Velvet Studio Turntable',
    category: 'audio',
    onHand: 58,
    safetyStock: 12,
    allocWebPct: 65,
    holdCapPerCustomer: 2,
    baseHoldMin: 12,
    demandPerMin: 4.0,
    demandStdPerMin: 1.4,
    leadMin: 20,
    ownerIdx: 1,
    activeWebQty: 19,
    activeMpQty: 6,
  },
  // 6-16. Healthy & moderate contention lines across categories
  {
    sku: 'VV-HM-06',
    name: 'Handblown Amber Carafe',
    category: 'home',
    onHand: 52,
    safetyStock: 8,
    allocWebPct: 70,
    holdCapPerCustomer: 4,
    baseHoldMin: 12,
    demandPerMin: 0.9,
    demandStdPerMin: 0.5,
    leadMin: 20,
    ownerIdx: 0,
    activeWebQty: 8,
    activeMpQty: 3,
  },
  {
    sku: 'VV-AP-07',
    name: 'Cashmere Ribbed Scarf',
    category: 'apparel',
    onHand: 74,
    safetyStock: 9,
    allocWebPct: 60,
    holdCapPerCustomer: 4,
    baseHoldMin: 14,
    demandPerMin: 1.1,
    demandStdPerMin: 0.6,
    leadMin: 25,
    ownerIdx: 1,
    activeWebQty: 10,
    activeMpQty: 5,
  },
  {
    sku: 'VV-TY-08',
    name: 'Nordic Maple Block Castle',
    category: 'toys',
    onHand: 46,
    safetyStock: 7,
    allocWebPct: 75,
    holdCapPerCustomer: 3,
    baseHoldMin: 10,
    demandPerMin: 0.7,
    demandStdPerMin: 0.45,
    leadMin: 30,
    ownerIdx: 1,
    activeWebQty: 6,
    activeMpQty: 2,
  },
  {
    sku: 'VV-AU-09',
    name: 'Pocket DAC Amp Mini',
    category: 'audio',
    onHand: 44,
    safetyStock: 5,
    allocWebPct: 80,
    holdCapPerCustomer: 2,
    baseHoldMin: 10,
    demandPerMin: 1.6,
    demandStdPerMin: 1.1,
    leadMin: 35,
    ownerIdx: 0,
    activeWebQty: 12,
    activeMpQty: 3,
  },
  {
    sku: 'VV-HM-10',
    name: 'Cedarwood Candle Trio',
    category: 'home',
    onHand: 90,
    safetyStock: 12,
    allocWebPct: 65,
    holdCapPerCustomer: 6,
    baseHoldMin: 15,
    demandPerMin: 0.8,
    demandStdPerMin: 0.4,
    leadMin: 15,
    ownerIdx: 1,
    activeWebQty: 9,
    activeMpQty: 4,
  },
  {
    sku: 'VV-AP-11',
    name: 'Waxed Canvas Weekender',
    category: 'apparel',
    onHand: 38,
    safetyStock: 6,
    allocWebPct: 70,
    holdCapPerCustomer: 2,
    baseHoldMin: 12,
    demandPerMin: 1.2,
    demandStdPerMin: 0.75,
    leadMin: 28,
    ownerIdx: 0,
    activeWebQty: 9,
    activeMpQty: 3,
  },
  {
    sku: 'VV-TY-12',
    name: 'Constellation Brass Kaleidoscope',
    category: 'toys',
    onHand: 60,
    safetyStock: 8,
    allocWebPct: 60,
    holdCapPerCustomer: 4,
    baseHoldMin: 12,
    demandPerMin: 0.6,
    demandStdPerMin: 0.35,
    leadMin: 20,
    ownerIdx: 1,
    activeWebQty: 5,
    activeMpQty: 3,
  },
  {
    sku: 'VV-AU-13',
    name: 'Walnut Desk Speakers',
    category: 'audio',
    onHand: 32,
    safetyStock: 4,
    allocWebPct: 75,
    holdCapPerCustomer: 2,
    baseHoldMin: 10,
    demandPerMin: 1.5,
    demandStdPerMin: 0.95,
    leadMin: 30,
    ownerIdx: 1,
    activeWebQty: 10,
    activeMpQty: 3,
  },
  {
    sku: 'VV-HM-14',
    name: 'Stoneware Espresso Set',
    category: 'home',
    onHand: 68,
    safetyStock: 10,
    allocWebPct: 55,
    holdCapPerCustomer: 4,
    baseHoldMin: 14,
    demandPerMin: 0.95,
    demandStdPerMin: 0.5,
    leadMin: 22,
    ownerIdx: 0,
    activeWebQty: 8,
    activeMpQty: 5,
  },
  {
    sku: 'VV-AP-15',
    name: 'Shearling Lodge Slippers',
    category: 'apparel',
    onHand: 54,
    safetyStock: 7,
    allocWebPct: 70,
    holdCapPerCustomer: 3,
    baseHoldMin: 12,
    demandPerMin: 1.3,
    demandStdPerMin: 0.65,
    leadMin: 24,
    ownerIdx: 1,
    activeWebQty: 9,
    activeMpQty: 3,
  },
  {
    sku: 'VV-TY-16',
    name: 'Artisan Chess & Walnut Board',
    category: 'toys',
    onHand: 42,
    safetyStock: 6,
    allocWebPct: 65,
    holdCapPerCustomer: 2,
    baseHoldMin: 12,
    demandPerMin: 0.85,
    demandStdPerMin: 0.5,
    leadMin: 25,
    ownerIdx: 0,
    activeWebQty: 6,
    activeMpQty: 2,
  },
];

export async function seed(store: DataStore<Schema>, ctx: SeedContext): Promise<void> {
  const rng = createRng(20261205);
  const nowMs = new Date(ctx.now).getTime();
  const people = ctx.people;
  const admin = people[0];
  const planner = people[1] ?? admin;
  const owners = [admin, planner];

  const stockRepo = store.repo('StockLine');
  const holdRepo = store.repo('CartHold');
  const eventRepo = store.repo('StockEvent');

  const createdLines: { id: string; spec: LineSpec }[] = [];

  for (const spec of LINE_SPECS) {
    const owner = owners[spec.ownerIdx] ?? admin;
    const row = await stockRepo.create({
      sku: spec.sku,
      name: spec.name,
      category: spec.category,
      onHand: spec.onHand,
      safetyStock: spec.safetyStock,
      allocWebPct: spec.allocWebPct,
      holdCapPerCustomer: spec.holdCapPerCustomer,
      baseHoldMin: spec.baseHoldMin,
      demandPerMin: spec.demandPerMin,
      demandStdPerMin: spec.demandStdPerMin,
      leadMin: spec.leadMin,
      ownerSub: owner.sub,
      ownerName: owner.displayName,
    });
    createdLines.push({ id: row.id, spec });
  }

  // Seed ~220 CartHolds deterministically across the 16 SKUs
  let custCounter = 1001;
  const nextCustomer = () => `cust-${custCounter++}`;

  const addActiveHolds = async (stockId: string, channel: HoldChannel, targetQty: number, cap: number) => {
    let rem = targetQty;
    while (rem > 0) {
      const qty = Math.min(rem, Math.max(1, Math.min(cap, 1 + Math.floor(rng() * Math.min(2, cap)))));
      rem -= qty;
      const ageMin = 1 + Math.floor(rng() * 5);
      const ttlMin = 3 + Math.floor(rng() * 10);
      await holdRepo.create({
        stockId,
        customerRef: nextCustomer(),
        qty,
        createdAt: new Date(nowMs - ageMin * 60_000).toISOString(),
        expiresAt: new Date(nowMs + ttlMin * 60_000).toISOString(),
        status: 'active',
        channel,
      });
    }
  };

  for (const { id, spec } of createdLines) {
    await addActiveHolds(id, 'web', spec.activeWebQty, spec.holdCapPerCustomer);
    await addActiveHolds(id, 'marketplace', spec.activeMpQty, spec.holdCapPerCustomer);

    if (spec.phantomPattern) {
      // Exact 12% yield over last hour: 3 converted, 22 expired
      for (let i = 0; i < 3; i++) {
        const expOffset = 8 + i * 14;
        await holdRepo.create({
          stockId: id,
          customerRef: nextCustomer(),
          qty: 1,
          createdAt: new Date(nowMs - (expOffset + 6) * 60_000).toISOString(),
          expiresAt: new Date(nowMs - expOffset * 60_000).toISOString(),
          status: 'converted',
          channel: 'web',
        });
      }
      for (let i = 0; i < 22; i++) {
        const expOffset = 3 + Math.floor((i * 52) / 22);
        await holdRepo.create({
          stockId: id,
          customerRef: nextCustomer(),
          qty: 2,
          createdAt: new Date(nowMs - (expOffset + 12) * 60_000).toISOString(),
          expiresAt: new Date(nowMs - expOffset * 60_000).toISOString(),
          status: 'expired',
          channel: i % 4 === 0 ? 'marketplace' : 'web',
        });
      }
    } else {
      // Healthy historical holds over the last hour (converted, expired, released)
      const histCount = 5 + Math.floor(rng() * 4);
      for (let i = 0; i < histCount; i++) {
        const r = rng();
        const status: HoldStatus = r < 0.62 ? 'converted' : r < 0.85 ? 'expired' : 'released';
        const expOffset = 4 + Math.floor(rng() * 50);
        await holdRepo.create({
          stockId: id,
          customerRef: nextCustomer(),
          qty: 1 + (i % 2),
          createdAt: new Date(nowMs - (expOffset + 8) * 60_000).toISOString(),
          expiresAt: new Date(nowMs - expOffset * 60_000).toISOString(),
          status,
          channel: i % 3 === 0 ? 'marketplace' : 'web',
        });
      }
    }
  }

  // 40 recent sales
  for (let i = 0; i < 40; i++) {
    const target = createdLines[i % createdLines.length];
    const minsAgo = 2 + i * 3;
    const qty = -(1 + (i % 3));
    await eventRepo.create({
      stockId: target.id,
      at: new Date(nowMs - minsAgo * 60_000).toISOString(),
      kind: 'sale',
      qty,
      note: `Flash checkout order #VV-${4200 + i}`,
      actorSub: i % 2 === 0 ? planner.sub : admin.sub,
    });
  }

  // 3 oversell cancellations with causes
  const cancels = [
    {
      line: createdLines[0],
      minsAgo: 28,
      qty: -1,
      note: 'Marketplace sync lag released last unit twice during 09:30 surge',
    },
    {
      line: createdLines[1],
      minsAgo: 54,
      qty: -2,
      note: 'Stale CDN cache allowed checkout after 12-minute hold expired',
    },
    {
      line: createdLines[2],
      minsAgo: 86,
      qty: -1,
      note: 'Safety cage was manually bypassed before warehouse count reconciled',
    },
  ];
  for (const c of cancels) {
    await eventRepo.create({
      stockId: c.line.id,
      at: new Date(nowMs - c.minsAgo * 60_000).toISOString(),
      kind: 'oversell_cancel',
      qty: c.qty,
      note: c.note,
      actorSub: admin.sub,
    });
  }

  // 2 initial receipts / stocktake notes
  await eventRepo.create({
    stockId: createdLines[4].id,
    at: new Date(nowMs - 140 * 60_000).toISOString(),
    kind: 'receipt',
    qty: 20,
    note: 'Morning dock replenishment — Bay 4 verified',
    actorSub: planner.sub,
  });
  await eventRepo.create({
    stockId: createdLines[8].id,
    at: new Date(nowMs - 115 * 60_000).toISOString(),
    kind: 'adjustment',
    qty: -2,
    note: 'Cycle count found two damaged retail boxes',
    actorSub: admin.sub,
  });
}
