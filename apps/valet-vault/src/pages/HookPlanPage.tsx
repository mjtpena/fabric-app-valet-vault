import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useApp } from '@x10/shared/runtime';
import { useAsync } from '@x10/shared/lib';
import {
  Badge,
  Button,
  DataState,
  Dialog,
  Field,
  InlineError,
  Input,
  PageHeader,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { MIN_TTL } from '../domain/config';
import { formatPct, type StockSnapshot } from '../domain/rules';
import { loadVaultData, updateHookPlan } from '../domain/vault';
import type { Schema } from '../model';

export function HookPlanPage() {
  const { store, me } = useApp<Schema>();
  const [params] = useSearchParams();
  const highlightSku = params.get('sku');

  const loader = useCallback(() => loadVaultData(store), [store]);
  const state = useAsync(loader, [loader]);

  const snapshots = state.data?.snapshots ?? [];

  const [editing, setEditing] = useState<StockSnapshot | null>(null);
  const [allocWebPct, setAllocWebPct] = useState('');
  const [safetyStock, setSafetyStock] = useState('');
  const [baseHoldMin, setBaseHoldMin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const shortfallCount = useMemo(() => snapshots.filter((s) => s.safetyDelta > 0).length, [snapshots]);
  const phantomCount = useMemo(() => snapshots.filter((s) => s.yieldMetrics.isPhantomDemand).length, [snapshots]);
  const avgWebPct = useMemo(
    () => (snapshots.length ? Math.round(snapshots.reduce((a, s) => a + s.line.allocWebPct, 0) / snapshots.length) : 0),
    [snapshots],
  );

  function openEdit(s: StockSnapshot) {
    setEditing(s);
    setAllocWebPct(String(s.line.allocWebPct));
    setSafetyStock(String(s.line.safetyStock));
    setBaseHoldMin(String(s.line.baseHoldMin));
    setError(null);
  }

  async function applyRecommended(s: StockSnapshot) {
    setError(null);
    try {
      await updateHookPlan(
        store,
        s.line.id,
        {
          safetyStock: s.recommendedSafety,
          ...(s.yieldMetrics.isPhantomDemand ? { baseHoldMin: MIN_TTL } : {}),
        },
        me,
      );
      setToast(`Applied recommended buffer (${s.recommendedSafety}) to ${s.line.sku}.`);
      await state.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply recommendation.');
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      await updateHookPlan(
        store,
        editing.line.id,
        {
          allocWebPct: Number(allocWebPct),
          safetyStock: Number(safetyStock),
          baseHoldMin: Number(baseHoldMin),
        },
        me,
      );
      setToast(`Updated hook plan for ${editing.line.sku}.`);
      setEditing(null);
      await state.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save hook plan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hook plan"
        subtitle="Channel web/marketplace split and variability-driven safety stock (⌈1.65 · σ · √lead⌉)."
      />

      <DataState state={state} isEmpty={(d) => d.snapshots.length === 0}>
        {() => (
          <>
        <StatStrip columns={3}>
          <Stat label="Average web split" value={`${avgWebPct}%`} hint={`${100 - avgWebPct}% marketplace`} />
          <Stat label="Safety shortfalls" value={shortfallCount} tone={shortfallCount > 0 ? 'warn' : 'ok'} />
          <Stat label="Phantom-demand SKUs" value={phantomCount} tone={phantomCount > 0 ? 'warn' : 'ok'} />
        </StatStrip>

        {error && <InlineError error={error} />}

        <TableWrap label="Channel allocation and safety recommender">
          <Table stickyHeader>
            <thead>
              <tr>
                <Th>SKU</Th>
                <Th>Item</Th>
                <Th numeric>Web / Mkt</Th>
                <Th numeric>σ / min</Th>
                <Th numeric>Lead (m)</Th>
                <Th numeric>Safety</Th>
                <Th numeric>Rec. safety</Th>
                <Th>1h Yield</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {snapshots.map((s) => {
                const canEdit = me.isAdmin || s.line.ownerSub === me.sub;
                return (
                  <Tr key={s.line.id} selected={highlightSku === s.line.sku} data-sku={s.line.sku}>
                    <Td className="font-mono text-xs">{s.line.sku}</Td>
                    <Td className="font-medium">{s.line.name}</Td>
                    <Td numeric>
                      {s.line.allocWebPct}% / {100 - s.line.allocWebPct}%
                    </Td>
                    <Td numeric>{s.line.demandStdPerMin.toFixed(2)}</Td>
                    <Td numeric>{s.line.leadMin}</Td>
                    <Td numeric>{s.line.safetyStock}</Td>
                    <Td numeric data-testid={`rec-safety-${s.line.sku}`}>
                      <span className={s.safetyDelta > 0 ? 'font-semibold text-warn-text' : 'text-fg'}>
                        {s.recommendedSafety}
                      </span>
                    </Td>
                    <Td>
                      {s.yieldMetrics.isPhantomDemand && s.yieldMetrics.yieldRate !== null ? (
                        <Badge tone="warn">Phantom {formatPct(s.yieldMetrics.yieldRate)} → 3m</Badge>
                      ) : s.yieldMetrics.yieldRate !== null ? (
                        <Badge tone="ok">{formatPct(s.yieldMetrics.yieldRate)}</Badge>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" disabled={!canEdit} onClick={() => openEdit(s)}>
                          Tune
                        </Button>
                        {(s.safetyDelta !== 0 || s.yieldMetrics.isPhantomDemand) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={!canEdit}
                            icon={<Check className="h-3.5 w-3.5" />}
                            onClick={() => applyRecommended(s)}
                          >
                            Apply rec
                          </Button>
                        )}
                      </div>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        </TableWrap>
          </>
        )}
      </DataState>

      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `Tune ${editing.line.sku}` : 'Tune'}
        description={editing?.line.name}
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <Field label="Web allocation (%)" htmlFor="hp-web" hint={`Marketplace gets ${Math.max(0, 100 - Number(allocWebPct || 0))}%`}>
              <Input id="hp-web" type="number" min={0} max={100} value={allocWebPct} onChange={(e) => setAllocWebPct(e.target.value)} />
            </Field>
            <Field
              label="Safety stock (units)"
              htmlFor="hp-safety"
              hint={`Recommended: ${editing.recommendedSafety} (σ=${editing.line.demandStdPerMin}, lead=${editing.line.leadMin}m)`}
            >
              <Input
                id="hp-safety"
                type="number"
                min={0}
                max={editing.line.onHand}
                value={safetyStock}
                onChange={(e) => setSafetyStock(e.target.value)}
              />
            </Field>
            <Field label="Base hold timer (minutes)" htmlFor="hp-ttl" hint="3–15 minutes">
              <Input id="hp-ttl" type="number" min={3} max={15} value={baseHoldMin} onChange={(e) => setBaseHoldMin(e.target.value)} />
            </Field>
            {error && <InlineError error={error} />}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" busy={busy}>
                Save plan
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </div>
  );
}
