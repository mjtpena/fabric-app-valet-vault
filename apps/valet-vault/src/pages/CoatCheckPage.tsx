import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { KeyRound, RefreshCw, Unlock } from 'lucide-react';
import { useApp } from '@x10/shared/runtime';
import { useAsync, usePolling } from '@x10/shared/lib';
import {
  Badge,
  Button,
  Callout,
  Card,
  DataState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  SegmentedControl,
  Select,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import {
  channelAtp,
  computeAdaptiveTtl,
  formatDurationMs,
  formatPct,
  isHoldLive,
} from '../domain/rules';
import { extendHold, loadVaultData, placeHold, releaseHold } from '../domain/vault';
import type { HoldChannel, Schema } from '../model';

export function CoatCheckPage() {
  const { store, me } = useApp<Schema>();
  const [params] = useSearchParams();
  const initialSku = params.get('sku') ?? '';

  const loader = useCallback(() => loadVaultData(store), [store]);
  const state = useAsync(loader, [loader]);
  usePolling(state.reload, 5000);

  const snapshots = state.data?.snapshots ?? [];
  const holds = state.data?.holds ?? [];
  const nowMs = state.data?.nowMs ?? Date.now();

  const [stockId, setStockId] = useState('');
  const [channel, setChannel] = useState<HoldChannel>('web');
  const [customerRef, setCustomerRef] = useState('cust-9001');
  const [qty, setQty] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (snapshots.length === 0) return;
    if (initialSku) {
      const match = snapshots.find((s) => s.line.sku === initialSku);
      if (match && !stockId) {
        setStockId(match.line.id);
        return;
      }
    }
    if (!stockId) setStockId(snapshots[0].line.id);
  }, [snapshots, initialSku, stockId]);

  const selected = useMemo(
    () => snapshots.find((s) => s.line.id === stockId) ?? snapshots[0] ?? null,
    [snapshots, stockId],
  );

  const availAtp = selected ? channelAtp(selected.atp, channel) : 0;
  const previewTtl = selected
    ? computeAdaptiveTtl(selected.line.baseHoldMin, availAtp, selected.line.demandPerMin)
    : 3;

  const liveHoldsForSelected = useMemo(
    () => (selected ? holds.filter((h) => h.stockId === selected.line.id && isHoldLive(h, nowMs)) : []),
    [holds, selected, nowMs],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    setBusy(true);
    try {
      const res = await placeHold(store, {
        stockId: selected.line.id,
        customerRef,
        qty: Number(qty),
        channel,
      });
      setToast(`Latched ${res.hold.qty} unit(s) for ${res.hold.customerRef} (${res.ttlMin} min TTL)`);
      await state.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place hold.');
    } finally {
      setBusy(false);
    }
  }

  async function handleExtend(id: string) {
    setError(null);
    try {
      await extendHold(store, id, 3);
      setToast('Extended hold by 3 minutes (capped at 15 min).');
      await state.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extend hold.');
    }
  }

  async function handleRelease(id: string) {
    setError(null);
    try {
      await releaseHold(store, id, me);
      setToast('Hold released back into channel ATP.');
      await state.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to release hold.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Coat check" subtitle="Issue, extend, or release cart holds against live channel ATP." />

      <DataState state={state} isEmpty={(d) => d.snapshots.length === 0}>
        {() => selected && (
          <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
            <Card>
              <form onSubmit={handleSubmit} className="space-y-4">
                <Field label="Stock line" htmlFor="cc-sku" required>
                  <Select
                    id="cc-sku"
                    value={selected.line.id}
                    onChange={(e) => {
                      setStockId(e.target.value);
                      setError(null);
                    }}
                  >
                    {snapshots.map((s) => (
                      <option key={s.line.id} value={s.line.id}>
                        {s.line.sku} — {s.line.name} (ATP {s.atp.atpTotal})
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Channel" htmlFor="cc-channel">
                  <SegmentedControl
                    label="Channel"
                    fullWidth
                    value={channel}
                    onChange={(v) => {
                      setChannel(v as HoldChannel);
                      setError(null);
                    }}
                    options={[
                      { value: 'web', label: `Web (ATP ${selected.atp.atpWeb})` },
                      { value: 'marketplace', label: `Marketplace (ATP ${selected.atp.atpMarketplace})` },
                    ]}
                  />
                </Field>

                <div className="grid grid-cols-2 gap-3">
                  <Field label="Customer ref" htmlFor="cc-cust" required>
                    <Input
                      id="cc-cust"
                      value={customerRef}
                      onChange={(e) => setCustomerRef(e.target.value)}
                      placeholder="cust-9001"
                    />
                  </Field>
                  <Field
                    label="Quantity"
                    htmlFor="cc-qty"
                    hint={`Cap ${selected.line.holdCapPerCustomer} · ATP ${availAtp}`}
                    required
                  >
                    <Input
                      id="cc-qty"
                      type="number"
                      min={1}
                      max={99}
                      value={qty}
                      onChange={(e) => setQty(e.target.value)}
                    />
                  </Field>
                </div>

                <div
                  className="rounded-lg border border-line bg-surface-sunken px-3 py-2.5 text-xs"
                  data-testid="ttl-preview"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Adaptive hold timer</span>
                    <span className="font-mono text-sm font-semibold text-fg">{previewTtl} min</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-muted">
                    <span>Demand {selected.line.demandPerMin}/min · Base {selected.line.baseHoldMin}m</span>
                    <span>P(oversell) {formatPct(selected.oversellProb)}</span>
                  </div>
                </div>

                {selected.yieldMetrics.isPhantomDemand && (
                  <Callout tone="warn" title="Phantom demand detected">
                    Last-hour hold yield is {formatPct(selected.yieldMetrics.yieldRate ?? 0)}. Consider lowering base TTL to 3 minutes in Hook plan.
                  </Callout>
                )}

                {error && <InlineError error={error} />}

                <Button
                  type="submit"
                  variant="primary"
                  busy={busy}
                  icon={<KeyRound className="h-4 w-4" />}
                  className="w-full"
                  data-testid="place-hold-btn"
                >
                  Latch hold ({previewTtl} min)
                </Button>
              </form>
            </Card>

            <div className="space-y-4">
              <StatStrip columns={4}>
                <Stat label="Web ATP" value={selected.atp.atpWeb} hint={`of ${selected.atp.webPool} pool`} />
                <Stat label="Marketplace ATP" value={selected.atp.atpMarketplace} hint={`of ${selected.atp.marketplacePool} pool`} />
                <Stat
                  label="P(oversell)"
                  value={formatPct(selected.oversellProb)}
                  tone={selected.risk === 'critical' ? 'bad' : selected.risk === 'warn' ? 'warn' : 'ok'}
                  hint={`λ = ${selected.lambda.toFixed(1)}`}
                />
                <Stat label="Safety cage" value={selected.line.safetyStock} hint={`rec ${selected.recommendedSafety}`} />
              </StatStrip>

              <Section title={`Live cubbies for ${selected.line.sku}`}>
                <TableWrap label="Live holds for selected SKU">
                  <Table density="compact">
                    <thead>
                      <tr>
                        <Th>Customer</Th>
                        <Th>Channel</Th>
                        <Th numeric>Qty</Th>
                        <Th numeric>Remaining</Th>
                        <Th>Actions</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {liveHoldsForSelected.length === 0 ? (
                        <Tr>
                          <Td colSpan={5} muted>
                            No active holds on this locker column.
                          </Td>
                        </Tr>
                      ) : (
                        liveHoldsForSelected.map((h) => (
                          <Tr key={h.id}>
                            <Td className="font-mono text-xs">{h.customerRef}</Td>
                            <Td>
                              <Badge tone="neutral">{h.channel}</Badge>
                            </Td>
                            <Td numeric>{h.qty}</Td>
                            <Td numeric>{formatDurationMs(new Date(h.expiresAt).getTime() - nowMs)}</Td>
                            <Td>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  icon={<RefreshCw className="h-3.5 w-3.5" />}
                                  onClick={() => handleExtend(h.id)}
                                >
                                  +3m
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  icon={<Unlock className="h-3.5 w-3.5" />}
                                  onClick={() => handleRelease(h.id)}
                                >
                                  Release
                                </Button>
                              </div>
                            </Td>
                          </Tr>
                        ))
                      )}
                    </tbody>
                  </Table>
                </TableWrap>
              </Section>
            </div>
          </div>
        )}
      </DataState>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </div>
  );
}
