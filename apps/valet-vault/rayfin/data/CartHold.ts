import { date, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

export type HoldStatus = 'active' | 'converted' | 'expired' | 'released';
export type HoldChannel = 'web' | 'marketplace';

@entity()
@role('authenticated', ['read', 'create', 'update'])
export class CartHold {
  @uuid() id!: string;
  @uuid() stockId!: string;
  @text({ min: 2, max: 40 }) customerRef!: string;
  @int() qty!: number;
  @date() createdAt!: Date;
  @date() expiresAt!: Date;
  @set('active', 'converted', 'expired', 'released') status!: HoldStatus;
  @set('web', 'marketplace') channel!: HoldChannel;
}
