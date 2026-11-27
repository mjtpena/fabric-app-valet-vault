import { decimal, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

export type StockCategory = 'audio' | 'home' | 'apparel' | 'toys';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.ownerSub),
})
@role('authenticated', 'update', {
  policy: (claims, item) => claims.sub.eq(item.ownerSub),
  exclude: ['ownerSub'],
})
@role('authenticated', 'delete', {
  policy: (claims, item) => claims.sub.eq(item.ownerSub),
})
export class StockLine {
  @uuid() id!: string;
  @text({ min: 2, max: 30 }) sku!: string;
  @text({ min: 3, max: 80 }) name!: string;
  @set('audio', 'home', 'apparel', 'toys') category!: StockCategory;
  @int() onHand!: number;
  @int() safetyStock!: number;
  @int() allocWebPct!: number;
  @int() holdCapPerCustomer!: number;
  @int() baseHoldMin!: number;
  @decimal() demandPerMin!: number;
  @decimal() demandStdPerMin!: number;
  @int() leadMin!: number;
  @text({ min: 1, max: 255 }) ownerSub!: string;
  @text({ min: 1, max: 100 }) ownerName!: string;
}
