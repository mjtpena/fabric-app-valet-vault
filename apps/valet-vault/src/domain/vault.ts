import type { DataStore } from '@x10/shared/data';
import type { Person } from '@x10/shared/identity';
import { PermissionError, RuleError } from './errors';

import { limits, type CartHold, type HoldChannel, type Schema, type StockEvent, type StockEventKind, type StockLine } from '../model';
import { MAX_TTL, MIN_TTL } from './config';
import {
  buildStockSnapshot,
  channelAtp,
  computeAdaptiveTtl,
  computeAtp,
  findActiveCustomerHold,
  isHoldLive,
  type StockSnapshot,
} from './rules';

export interface VaultData {
  lines: StockLine[];
  holds: CartHold[];
  events: StockEvent[];
  snapshots: StockSnapshot[];
  nowMs: number;
}

export async function loadVaultData(store: DataStore<Schema>, nowMs = Date.now()): Promise<VaultData> {
  const [lines, holds, events] = await Promise.all([
    store.repo('StockLine').list(),
    store.repo('CartHold').list(),
    store.repo('StockEvent').list(),
  ]);

  lines.sort((a, b) => a.sku.localeCompare(b.sku));
  holds.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  const snapshots = lines.map((line) => buildStockSnapshot(line, holds, nowMs));
  return { lines, holds, events, snapshots, nowMs };
}

export interface PlaceHoldInput {
  stockId: string;
  customerRef: string;
  qty: number;
  channel: HoldChannel;
}

export async function placeHold(
  store: DataStore<Schema>,
  input: PlaceHoldInput,
  nowMs = Date.now(),
): Promise<{ hold: CartHold; ttlMin: number }> {
  const customerRef = input.customerRef.trim();
  if (customerRef.length < limits.customerRef.min || customerRef.length > limits.customerRef.max) {
    throw new RuleError(`Customer reference must be ${limits.customerRef.min}–${limits.customerRef.max} characters.`);
  }
  if (!Number.isInteger(input.qty) || input.qty < 1) {
    throw new RuleError('Hold quantity must be a whole number of at least 1.');
  }

  const line = await store.repo('StockLine').get(input.stockId);
  if (!line) throw new RuleError('Stock line not found.');

  if (input.qty > line.holdCapPerCustomer) {
    throw new RuleError(
      `Quantity ${input.qty} exceeds customer cap of ${line.holdCapPerCustomer} for ${line.sku}.`,
    );
  }

  const holds = await store.repo('CartHold').list();

  // Rule 3: at most one active hold per SKU per customer
  const existing = findActiveCustomerHold(holds, line.id, customerRef, nowMs);
  if (existing) {
    throw new RuleError(
      `${customerRef} already has an active hold (${existing.qty} units) on ${line.sku}. Release or extend it instead.`,
    );
  }

  // Rule 1: qty <= ATP for channel
  const atp = computeAtp(line, holds, nowMs);
  const avail = channelAtp(atp, input.channel);
  if (input.qty > avail) {
    const channelLabel = input.channel === 'web' ? 'Web' : 'Marketplace';
    throw new RuleError(
      `Cannot hold ${input.qty} units on ${channelLabel}: ${channelLabel} ATP is ${avail} (${line.sku}).`,
    );
  }

  // Rule 2: adaptive hold TTL
  const ttlMin = computeAdaptiveTtl(line.baseHoldMin, avail, line.demandPerMin);
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + Math.round(ttlMin * 60_000)).toISOString();

  const hold = await store.repo('CartHold').create({
    stockId: line.id,
    customerRef,
    qty: input.qty,
    createdAt,
    expiresAt,
    status: 'active',
    channel: input.channel,
  });

  return { hold, ttlMin };
}

export async function extendHold(
  store: DataStore<Schema>,
  holdId: string,
  extraMin: number,
  nowMs = Date.now(),
): Promise<CartHold> {
  const hold = await store.repo('CartHold').get(holdId);
  if (!hold) throw new RuleError('Hold not found.');
  if (!isHoldLive(hold, nowMs)) {
    throw new RuleError('Only live active holds can be extended.');
  }
  const currentExp = new Date(hold.expiresAt).getTime();
  const maxExp = nowMs + MAX_TTL * 60_000;
  const nextExp = Math.min(maxExp, currentExp + Math.max(MIN_TTL, extraMin) * 60_000);
  return store.repo('CartHold').update(holdId, {
    expiresAt: new Date(nextExp).toISOString(),
  });
}

export async function releaseHold(
  store: DataStore<Schema>,
  holdId: string,
  actor: Person,
): Promise<CartHold> {
  const hold = await store.repo('CartHold').get(holdId);
  if (!hold) throw new RuleError('Hold not found.');
  if (!actor.isAdmin && hold.status !== 'active') {
    throw new PermissionError('Only a duty manager can override non-active holds.');
  }
  return store.repo('CartHold').update(holdId, { status: 'released' });
}

export async function convertHold(
  store: DataStore<Schema>,
  holdId: string,
  actor: Person,
  nowMs = Date.now(),
): Promise<CartHold> {
  const hold = await store.repo('CartHold').get(holdId);
  if (!hold) throw new RuleError('Hold not found.');
  if (hold.status !== 'active') throw new RuleError('Only active holds can be converted to a sale.');

  const line = await store.repo('StockLine').get(hold.stockId);
  if (!line) throw new RuleError('Stock line not found.');

  const updated = await store.repo('CartHold').update(holdId, { status: 'converted' });
  await store.repo('StockLine').update(line.id, { onHand: Math.max(0, line.onHand - hold.qty) });
  await store.repo('StockEvent').create({
    stockId: line.id,
    at: new Date(nowMs).toISOString(),
    kind: 'sale',
    qty: -hold.qty,
    note: `Converted hold ${hold.customerRef} (${hold.channel})`,
    actorSub: actor.sub,
  });
  return updated;
}

export async function updateHookPlan(
  store: DataStore<Schema>,
  stockId: string,
  patch: { allocWebPct?: number; safetyStock?: number; baseHoldMin?: number; holdCapPerCustomer?: number },
  actor: Person,
): Promise<StockLine> {
  const line = await store.repo('StockLine').get(stockId);
  if (!line) throw new RuleError('Stock line not found.');
  if (!actor.isAdmin && line.ownerSub !== actor.sub) {
    throw new PermissionError('Only the stock owner or a duty manager can update allocation or safety stock.');
  }

  const nextWeb = patch.allocWebPct ?? line.allocWebPct;
  const nextSafety = patch.safetyStock ?? line.safetyStock;
  const nextBaseHold = patch.baseHoldMin ?? line.baseHoldMin;
  const nextCap = patch.holdCapPerCustomer ?? line.holdCapPerCustomer;

  if (nextWeb < 0 || nextWeb > 100) throw new RuleError('Web allocation must be 0–100%.');
  if (nextSafety < 0 || nextSafety > line.onHand) {
    throw new RuleError(`Safety stock must be between 0 and on-hand (${line.onHand}).`);
  }
  if (nextBaseHold < MIN_TTL || nextBaseHold > MAX_TTL) {
    throw new RuleError(`Base hold time must be ${MIN_TTL}–${MAX_TTL} minutes.`);
  }
  if (nextCap < 1 || nextCap > 20) {
    throw new RuleError('Customer hold cap must be 1–20 units.');
  }

  return store.repo('StockLine').update(stockId, {
    allocWebPct: Math.round(nextWeb),
    safetyStock: Math.round(nextSafety),
    baseHoldMin: Math.round(nextBaseHold),
    holdCapPerCustomer: Math.round(nextCap),
  });
}

export async function recordStockEvent(
  store: DataStore<Schema>,
  input: { stockId: string; kind: StockEventKind; qty: number; note: string },
  actor: Person,
  nowMs = Date.now(),
): Promise<StockEvent> {
  const line = await store.repo('StockLine').get(input.stockId);
  if (!line) throw new RuleError('Stock line not found.');
  if (!actor.isAdmin && line.ownerSub !== actor.sub) {
    throw new PermissionError('Only the stock owner or a duty manager can record stocktake events.');
  }
  const note = input.note.trim();
  if (!note) throw new RuleError('A note is required for every inventory event.');
  if (note.length > limits.note.max) {
    throw new RuleError(`Note must be at most ${limits.note.max} characters.`);
  }
  if (!Number.isInteger(input.qty) || input.qty === 0) {
    throw new RuleError('Quantity must be a non-zero whole number.');
  }

  const signedQty = input.kind === 'sale' || input.kind === 'oversell_cancel' ? -Math.abs(input.qty) : input.qty;
  const nextOnHand = line.onHand + signedQty;
  if (nextOnHand < 0) {
    throw new RuleError(`Adjustment would reduce on-hand below zero (current: ${line.onHand}).`);
  }

  const ev = await store.repo('StockEvent').create({
    stockId: line.id,
    at: new Date(nowMs).toISOString(),
    kind: input.kind,
    qty: signedQty,
    note,
    actorSub: actor.sub,
  });

  if (input.kind !== 'oversell_cancel') {
    await store.repo('StockLine').update(line.id, { onHand: nextOnHand });
  }

  return ev;
}
