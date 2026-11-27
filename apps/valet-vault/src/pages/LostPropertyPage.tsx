import { useCallback, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useApp } from '@x10/shared/runtime';
import { useAsync } from '@x10/shared/lib';
import {
  Badge,
  Button,
  Card,
  DataState,
  Dialog,
  EmptyState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  Select,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  TextArea,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { loadVaultData, recordStockEvent } from '../domain/vault';
import type { Schema } from '../model';

export function LostPropertyPage() {
  const { store, me } = useApp<Schema>();
  const loader = useCallback(() => loadVaultData(store), [store]);
  const state = useAsync(loader, [loader]);

  const lines = state.data?.lines ?? [];
  const events = state.data?.events ?? [];
  const linesById = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);

  const cancels = useMemo(() => events.filter((e) => e.kind === 'oversell_cancel'), [events]);
  const recentSales = useMemo(() => events.filter((e) => e.kind === 'sale').slice(0, 20), [events]);

  const [open, setOpen] = useState(false);
  const [stockId, setStockId] = useState('');
  const [qty, setQty] = useState('1');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function handleLogCancel(e: React.FormEvent) {
    e.preventDefault();
    const targetId = stockId || lines[0]?.id;
    if (!targetId) return;
    setBusy(true);
    setError(null);
    try {
      await recordStockEvent(store, { stockId: targetId, kind: 'oversell_cancel', qty: Number(qty), note }, me);
      setToast('Oversell cancellation logged to the append-only ledger.');
      setNote('');
      setOpen(false);
      await state.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log cancellation.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lost property"
        subtitle="Oversell cancellations with root-cause notes alongside recent flash-sale checkouts."
        actions={
          <Button
            variant="secondary"
            icon={<AlertTriangle className="h-4 w-4" />}
            onClick={() => {
              setStockId(lines[0]?.id ?? '');
              setError(null);
              setOpen(true);
            }}
          >
            Log oversell incident
          </Button>
        }
      />

      <DataState state={state} isEmpty={(d) => d.lines.length === 0}>
        {() => (
          <>
        <StatStrip columns={3}>
          <Stat label="Oversell cancellations" value={cancels.length} tone={cancels.length > 0 ? 'bad' : 'ok'} />
          <Stat
            label="Cancelled units"
            value={cancels.reduce((a, e) => a + Math.abs(e.qty), 0)}
            tone={cancels.length > 0 ? 'bad' : 'ok'}
          />
          <Stat label="Recent flash sales" value={events.filter((e) => e.kind === 'sale').length} tone="ok" />
        </StatStrip>

        <Section title="Oversell cancellations">
          {cancels.length === 0 ? (
            <EmptyState title="Zero oversell cancellations" bordered>
              No orders have been cancelled for stock exhaustion.
            </EmptyState>
          ) : (
            <TableWrap label="Oversell cancellations">
              <Table>
                <thead>
                  <tr>
                    <Th>Time</Th>
                    <Th>SKU</Th>
                    <Th numeric>Units</Th>
                    <Th>Cause</Th>
                  </tr>
                </thead>
                <tbody>
                  {cancels.map((c) => {
                    const line = linesById.get(c.stockId);
                    return (
                      <Tr key={c.id}>
                        <Td className="font-mono text-xs text-muted">
                          {new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Td>
                        <Td>
                          <span className="font-mono text-xs">{line?.sku}</span>{' '}
                          <span className="font-medium">{line?.name}</span>
                        </Td>
                        <Td numeric>{c.qty}</Td>
                        <Td>{c.note ?? '—'}</Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </Section>

        <Section title="Recent completed sales">
          <Card>
            <TableWrap label="Recent sales">
              <Table density="compact">
                <thead>
                  <tr>
                    <Th>Time</Th>
                    <Th>SKU</Th>
                    <Th numeric>Qty</Th>
                    <Th>Order note</Th>
                  </tr>
                </thead>
                <tbody>
                  {recentSales.map((s) => {
                    const line = linesById.get(s.stockId);
                    return (
                      <Tr key={s.id}>
                        <Td className="font-mono text-xs text-muted">
                          {new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Td>
                        <Td>
                          <Badge tone="ok">{line?.sku ?? '—'}</Badge>
                        </Td>
                        <Td numeric>{s.qty}</Td>
                        <Td muted>{s.note ?? '—'}</Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableWrap>
          </Card>
        </Section>
          </>
        )}
      </DataState>

      <Dialog open={open} onClose={() => setOpen(false)} title="Log oversell cancellation">
        <form onSubmit={handleLogCancel} className="space-y-4">
          <Field label="Stock line" htmlFor="lp-sku" required>
            <Select id="lp-sku" value={stockId} onChange={(e) => setStockId(e.target.value)}>
              {lines.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.sku} — {l.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cancelled units" htmlFor="lp-qty" required>
            <Input id="lp-qty" type="number" min={1} max={50} value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
          <Field label="Root cause" htmlFor="lp-note" required counter={{ value: note.length, max: 200 }}>
            <TextArea
              id="lp-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Explain why the oversell occurred…"
            />
          </Field>
          {error && <InlineError error={error} />}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" busy={busy}>
              Record incident
            </Button>
          </div>
        </form>
      </Dialog>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </div>
  );
}
