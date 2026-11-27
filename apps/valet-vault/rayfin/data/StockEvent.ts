import { date, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

export type StockEventKind = 'receipt' | 'sale' | 'adjustment' | 'oversell_cancel';

/** Append-only inventory ledger: authenticated users may read and create, never update or delete. */
@entity()
@role('authenticated', ['read', 'create'])
export class StockEvent {
  @uuid() id!: string;
  @uuid() stockId!: string;
  @date() at!: Date;
  @set('receipt', 'sale', 'adjustment', 'oversell_cancel') kind!: StockEventKind;
  @int() qty!: number;
  @text({ max: 200, optional: true }) note?: string;
  @text({ min: 1, max: 100 }) actorSub!: string;
}
