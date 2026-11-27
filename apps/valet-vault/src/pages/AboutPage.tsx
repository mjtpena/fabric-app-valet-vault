import { Callout, Card, PageHeader, Section, Table, TableWrap, Td, Th, Tr } from '@x10/shared/ui';

import {
  CHECKOUT_MIN,
  MAX_TTL,
  MIN_TTL,
  OVERSELL_CRIT,
  OVERSELL_WARN,
  PHANTOM_YIELD,
  SAFETY_Z,
} from '../domain/config';

export function AboutPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="About Valet Vault"
        subtitle="Flash-sale cart holds, adaptive timers, and Poisson oversell protection."
      />

      <Card>
        <div className="space-y-3 text-sm leading-relaxed text-fg">
          <p>
            During a flash sale, hundreds of units appear “in stock” to thousands of carts at once. When holds expire
            inconsistently, multiple shoppers check out the same final unit and cancellation emails damage brand trust.
          </p>
          <p>
            <strong>Valet Vault</strong> computes channel-specific Available-to-Promise (ATP) after safety buffers and
            live holds, shrinks hold timers automatically under high demand, surfaces Poisson oversell probability before
            a cancellation happens, and sizes safety buffers from demand variability rather than hunches.
          </p>
        </div>
      </Card>

      <Section title="Rules & thresholds (config.ts)">
        <TableWrap label="Domain rules and constants">
          <Table density="compact">
            <thead>
              <tr>
                <Th>Rule / constant</Th>
                <Th numeric>Value</Th>
                <Th>Formula & effect</Th>
              </tr>
            </thead>
            <tbody>
              <Tr>
                <Td className="font-medium">Channel ATP</Td>
                <Td numeric>0–100%</Td>
                <Td className="font-mono text-xs">
                  ATP_web = ⌊(onHand − safety) × allocWebPct/100⌋ − Σ active web holds
                </Td>
              </Tr>
              <Tr>
                <Td className="font-medium">Adaptive hold TTL</Td>
                <Td numeric>
                  {MIN_TTL}–{MAX_TTL} min
                </Td>
                <Td className="font-mono text-xs">
                  clamp(baseHoldMin × ATP / (demandPerMin × baseHoldMin), {MIN_TTL}, {MAX_TTL})
                </Td>
              </Tr>
              <Tr>
                <Td className="font-medium">Customer cap</Td>
                <Td numeric>1 active</Td>
                <Td>At most one active hold per SKU per customer, and qty ≤ holdCapPerCustomer.</Td>
              </Tr>
              <Tr>
                <Td className="font-medium">Oversell probability</Td>
                <Td numeric>
                  {(OVERSELL_WARN * 100).toFixed(0)}% / {(OVERSELL_CRIT * 100).toFixed(0)}%
                </Td>
                <Td className="font-mono text-xs">
                  λ = demandPerMin × {CHECKOUT_MIN}m; P(oversell) = 1 − CDF(ATP; λ)
                </Td>
              </Tr>
              <Tr>
                <Td className="font-medium">Safety stock</Td>
                <Td numeric>z = {SAFETY_Z}</Td>
                <Td className="font-mono text-xs">⌈{SAFETY_Z} × demandStdPerMin × √leadMin⌉ (~95% service level)</Td>
              </Tr>
              <Tr>
                <Td className="font-medium">Phantom demand</Td>
                <Td numeric>&lt;{(PHANTOM_YIELD * 100).toFixed(0)}%</Td>
                <Td>1h hold yield converted / (converted + expired) below 25% recommends {MIN_TTL}m TTL.</Td>
              </Tr>
            </tbody>
          </Table>
        </TableWrap>
      </Section>

      <Callout tone="info" title="Operational decision support">
        Valet Vault supports inventory reservation operations and flash-sale capacity planning using standard Poisson
        and normal-approximation service-level models (z = {SAFETY_Z}). It is an operational tool and not legal,
        accounting, or compliance advice.
      </Callout>
    </div>
  );
}
