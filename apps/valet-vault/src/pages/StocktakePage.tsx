import { useCallback, useMemo, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { useApp } from '@x10/shared/runtime';
import { useAsync } from '@x10/shared/lib';
import {
  Badge,
  Button,
  Card,
  DataState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  SegmentedControl,
  Select,
  Table,
  TableWrap,
  Td,
  TextArea,
  Th,
  Toast,
  Tr,
  type Tone,
} from '@x10/shared/ui';

import { loadVaultData, recordStockEvent } from '../domain/vault';
import type { Schema, StockEventKind } from '../model';

const kindTone: Record<StockEventKind, Tone> = {
  receipt: 'ok',
  adjustment: 'warn',
  sale: 'neutral',
  oversell_cancel: 'bad',
};

export function StocktakePage() {
  const { store, me } = useApp<Schema>();
  const loader = useCallback(() => loadVaultData(store), [store]);
  const state = useAsync(loader, [loader]);

  const lines = state.data?.lines ?? [];
  const events = state.data?.events ?? [];
  const linesById = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);
  const stocktakeEvents = useMemo(
    () => events.filter((e) => e.kind === 'receipt' || e.kind === 'adjustment'),
    [events],
  );

  const [stockId, setStockId] = useState('');
  const [kind, setKind] = useState<'receipt' | 'adjustment'>('receipt');
  const [qty, setQty] = useState('10');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const selectedLine = useMemo(
    () => lines.find((l) => l.id === stockId) ?? lines[0] ?? null,
    [lines, stockId],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLine) return;
    setBusy(true);
    setError(null);
    try {
      await recordStockEvent(
        store,
        {
          stockId: selectedLine.id,
          kind,
          qty: Number(qty),
          note,
        },
        me,
      );
      setToast(`Recorded ${kind} (${qty}) for ${selectedLine.sku}.`);
      setNote('');
      await state.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record stocktake.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Stocktake" subtitle="Record dock receipts and cycle-count adjustments into the append-only ledger." />

      <DataState state={state} isEmpty={(d) => d.lines.length === 0}>
        {() => selectedLine && (
          <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
            <Card>
              <form onSubmit={handleSubmit} className="space-y-4">
                <Field label="Stock line" htmlFor="st-sku" required>
                  <Select id="st-sku" value={selectedLine.id} onChange={(e) => setStockId(e.target.value)}>
                    {lines.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.sku} — {l.name} (On hand {l.onHand})
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Event kind" htmlFor="st-kind">
                  <SegmentedControl
                    label="Event kind"
                    fullWidth
                    value={kind}
                    onChange={(v) => setKind(v as 'receipt' | 'adjustment')}
                    options={[
                      { value: 'receipt', label: 'Receipt (+)' },
                      { value: 'adjustment', label: 'Adjustment (±)' },
                    ]}
                  />
                </Field>

                <Field
                  label="Signed quantity"
                  htmlFor="st-qty"
                  hint={`Current on-hand: ${selectedLine.onHand} · Safety cage: ${selectedLine.safetyStock}`}
                  required
                >
                  <Input id="st-qty" type="number" value={qty} onChange={(e) => setQty(e.target.value)} />
                </Field>

                <Field label="Audit note" htmlFor="st-note" required counter={{ value: note.length, max: 200 }}>
                  <TextArea
                    id="st-note"
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Bay receipt number or cycle-count finding…"
                  />
                </Field>

                {error && <InlineError error={error} />}

                <Button type="submit" variant="primary" busy={busy} icon={<ClipboardCheck className="h-4 w-4" />} className="w-full">
                  Append stock event
                </Button>
              </form>
            </Card>

            <Section title="Receipts & adjustments ledger">
              <TableWrap label="Stocktake ledger">
                <Table>
                  <thead>
                    <tr>
                      <Th>Time</Th>
                      <Th>SKU</Th>
                      <Th>Kind</Th>
                      <Th numeric>Qty</Th>
                      <Th>Note</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {stocktakeEvents.map((ev) => {
                      const line = linesById.get(ev.stockId);
                      return (
                        <Tr key={ev.id}>
                          <Td className="font-mono text-xs text-muted">
                            {new Date(ev.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </Td>
                          <Td className="font-mono text-xs">{line?.sku ?? '—'}</Td>
                          <Td>
                            <Badge tone={kindTone[ev.kind]}>{ev.kind}</Badge>
                          </Td>
                          <Td numeric>{ev.qty > 0 ? `+${ev.qty}` : ev.qty}</Td>
                          <Td>{ev.note ?? '—'}</Td>
                        </Tr>
                      );
                    })}
                  </tbody>
                </Table>
              </TableWrap>
            </Section>
          </div>
        )}
      </DataState>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </div>
  );
}
