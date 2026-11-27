# Valet Vault

Sellable stock is on-hand minus safety stock minus live holds. **Valet Vault** protects flash-sale inventory with channel-aware Available-to-Promise (ATP), adaptive hold timers that shrink under pressure, real-time Poisson oversell probability, and variability-driven safety stock recommendations.

![Screenshot](apps/valet-vault/docs/screenshot.png)


## This repository

```text
apps/valet-vault/   the app: React + Vite frontend, Rayfin data model (rayfin/), tests, demo walkthrough
shared/         shared package (@x10/shared): data store, sign-in runtime, UI kit, charts
tools/          deploy, seed, SQL and secrets-check scripts
```

Quick start (no Fabric tenant needed, runs in demo mode with sample data):

```bash
npm install
npm run dev
```

## The problem & standard

During a flash sale, hundreds of units appear available to thousands of shopping carts at once. When holds expire inconsistently, multiple shoppers are told they can buy the same last unit, and cancellation emails damage the brand. Operations teams pad safety stock by feel instead of math.

Valet Vault applies standard inventory operations models: channel-partitioned ATP, Poisson checkout-window demand (`λ = demandPerMin × 6 min`, `P(oversell) = 1 − CDF(ATP; λ)`), and normal-approximation safety stock (`⌈1.65 × σ × √leadMin⌉` for a 95% one-sided service level).

## What it looks like

The home screen is **the brass locker bank**—a warm-lit oak-and-brass reserve vault rendered in lazy-loaded Three.js with a complete architectural SVG fallback (`?nowebgl` or reduced motion). Each of the 16 locker columns represents one SKU: open glowing cubbies are free ATP units, latched brass doors with countdown rings are active cart holds, the barred cage at the bottom holds safety stock, and critical oversell pressure lights a warning beacon on the crown.

- **Lenses (`1`–`5`):** Oversell risk, ATP headroom, Hold expiry, Safety buffer, Category.
- **View as (`V`):** Merchandiser or Ops lead.
- **Today panel:** 3–5 ranked actionable items (critical oversell risk, zero-ATP lockers, phantom-demand hoarding, safety shortfalls, soonest expiring holds).
- **Tools:** **Coat check** (place, extend, release holds), **Brass tags** (full hold ledger), **Hook plan** (channel split & safety recommender), **Lost property** (oversell cancellations & sales), **Stocktake** (append-only receipts & adjustments).
- **Accessible fallback (`L`):** Sortable SKU & active-hold table with full keyboard support.

## Prerequisites

- Microsoft Fabric Apps workload enabled in a workspace on a capacity
- Edit permission on the target workspace
- Node.js 20+

## Run locally

```bash
# At the repository root
npm install

# Demo mode with deterministic seed and persona switcher (port 5237)
npm run dev -w @x10/valet-vault

# Connected to a Fabric workspace
npm run dev:fabric -w @x10/valet-vault
```

## Deploy

```bash
cd apps/valet-vault
npx rayfin up --workspace-id <your-workspace-id>
```

## Seed & admin setup

```bash
cd apps/valet-vault
npm run seed:fabric -- --admin-email you@org.com
```

The first persona (`Elena Vance`, Duty manager) is the default admin in demo mode. In Fabric mode, assign the `isAdmin` flag on the corresponding `Person` row to grant duty-manager privileges.

## How it works

### Entities

| Entity | Purpose | Row-level security |
| --- | --- | --- |
| `StockLine` | SKU inventory, safety stock, channel split, demand parameters | Authenticated read; create/update/delete scoped to `claims.sub.eq(item.ownerSub)` (`ownerSub` excluded on update) |
| `CartHold` | Active, converted, expired, and released cart holds | Authenticated read, create, and update (storefront / test checkout) |
| `StockEvent` | Append-only ledger of receipts, sales, adjustments, oversell cancellations | Authenticated read and create only (no update or delete roles) |

### Domain rules & enforcement

- **Rule 1 (ATP):** `ATP_web = ⌊(onHand − safetyStock) × allocWebPct / 100⌋ − Σ active web holds`; marketplace is the complement. Enforced in `src/domain/rules.ts` and `placeHold()`.
- **Rule 2 (Adaptive TTL):** `clamp(baseHoldMin × ATP / (demandPerMin × baseHoldMin), 3, 15)` minutes.
- **Rule 3 (Customer cap):** `qty ≤ holdCapPerCustomer` and at most one active hold per SKU per customer.
- **Rule 4 (Oversell probability):** `λ = demandPerMin × 6`, `P(oversell) = 1 − CDF(ATP; λ)`. Warning > 5%, critical > 20%.
- **Rule 5 (Safety stock & phantom demand):** `⌈1.65 × σ × √leadMin⌉`; 1-hour yield below 25% flags phantom demand and recommends 3-minute TTL.

## Known limits

- Admin overrides by Duty managers (releasing holds or tuning another planner's stock line) are enforced in `src/domain/vault.ts` because Rayfin row policies evaluate `claims.sub` against row fields rather than an external role table.
- Automatic background expiry sweeping runs on read/evaluation (`isHoldLive`) rather than a server-side cron job.

## Later

- Connect `CartHold` mutations to a storefront webhook or Fabric Eventstream for sub-second hold expiry.
- Export oversell incident post-mortems from Lost property to OneLake.

## Gallery

**Title:** 12 Days of Fabric Apps: Day 1.5 – Valet Vault

**Blurb:** Flash sales turn scarce inventory into a race between thousands of carts and inconsistent hold timers. Built for AI at Work, Valet Vault models your live stock as a warm-lit oak-and-brass locker bank where open cubbies show free ATP, latched brass doors run adaptive countdown timers, and a barred cage guards variability-based safety stock. Duty managers see Poisson oversell risk before the last unit is promised twice, spot phantom-demand hoarding, and tune channel splits from one calm workspace.

**Tags:** `Partner | 12 Days of Fabric Apps`

## License

MIT. See [LICENSE](LICENSE).
