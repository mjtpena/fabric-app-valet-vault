import type { EntityDefs } from '@x10/shared/data';
import { AppMarkerDef, PersonDef, type AppMarker, type Person } from '@x10/shared/identity';

export type StockCategory = 'audio' | 'home' | 'apparel' | 'toys';
export type HoldStatus = 'active' | 'converted' | 'expired' | 'released';
export type HoldChannel = 'web' | 'marketplace';
export type StockEventKind = 'receipt' | 'sale' | 'adjustment' | 'oversell_cancel';

export const limits = {
  sku: { min: 2, max: 30 },
  name: { min: 3, max: 80 },
  customerRef: { min: 2, max: 40 },
  note: { max: 200 },
  ownerName: { min: 1, max: 100 },
} as const;

export interface StockLine {
  id: string;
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
  ownerSub: string;
  ownerName: string;
}

export interface CartHold {
  id: string;
  stockId: string;
  customerRef: string;
  qty: number;
  createdAt: string;
  expiresAt: string;
  status: HoldStatus;
  channel: HoldChannel;
}

export interface StockEvent {
  id: string;
  stockId: string;
  at: string;
  kind: StockEventKind;
  qty: number;
  note: string | null;
  actorSub: string;
}

export type Schema = {
  Person: Person;
  AppMarker: AppMarker;
  StockLine: StockLine;
  CartHold: CartHold;
  StockEvent: StockEvent;
};

export const defs: EntityDefs<Schema> = {
  Person: PersonDef,
  AppMarker: AppMarkerDef,
  StockLine: {
    name: 'StockLine',
    fields: {
      id: 'uuid',
      sku: 'text',
      name: 'text',
      category: 'text',
      onHand: 'int',
      safetyStock: 'int',
      allocWebPct: 'int',
      holdCapPerCustomer: 'int',
      baseHoldMin: 'int',
      demandPerMin: 'decimal',
      demandStdPerMin: 'decimal',
      leadMin: 'int',
      ownerSub: 'text',
      ownerName: 'text',
    },
  },
  CartHold: {
    name: 'CartHold',
    fields: {
      id: 'uuid',
      stockId: 'uuid',
      customerRef: 'text',
      qty: 'int',
      createdAt: 'date',
      expiresAt: 'date',
      status: 'text',
      channel: 'text',
    },
  },
  StockEvent: {
    name: 'StockEvent',
    fields: {
      id: 'uuid',
      stockId: 'uuid',
      at: 'date',
      kind: 'text',
      qty: 'int',
      note: 'text',
      actorSub: 'text',
    },
  },
};
