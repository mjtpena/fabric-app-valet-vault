import { useCallback, useMemo, useState } from 'react';
import { CheckCircle2, Unlock } from 'lucide-react';
import { useApp } from '@x10/shared/runtime';
import { useAsync, usePolling } from '@x10/shared/lib';
import {
  Badge,
  Button,
  DataState,
  FilterSelect,
  InlineError,
  PageHeader,
  SearchInput,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Toolbar,
  Tr,
  type Tone,
} from '@x10/shared/ui';

import { formatDurationMs, isHoldLive } from '../domain/rules';
import { convertHold, loadVaultData, releaseHold } from '../domain/vault';
import type { HoldChannel, HoldStatus, Schema } from '../model';

const statusTone: Record<HoldStatus, Tone> = {
  active: 'brand',
  converted: 'ok',
  expired: 'warn',
  released: 'neutral',
};

export function BrassTagsPage() {
  const { store, me } = useApp<Schema>();
  const loader = useCallback(() => loadVaultData(store), [store]);
  const state = useAsync(loader, [loader]);
  usePolling(state.reload, 5000);

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | HoldStatus>('active');
  const [channel, setChannel] = useState<'all' | HoldChannel>('all');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const linesById = useMemo(
    () => new Map((state.data?.lines ?? []).map((l) => [l.id, l])),
    [state.data?.lines],
  );
  const holds = state.data?.holds ?? [];
  const nowMs = state.data?.nowMs ?? Date.now();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return holds.filter((h) => {
      if (status !== 'all' && h.status !== status) return false;
      if (channel !== 'all' && h.channel !== channel) return false;
      if (!q) return true;
      const line = linesById.get(h.stockId);
      return (
        h.customerRef.toLowerCase().includes(q) ||
        (line?.sku.toLowerCase().includes(q) ?? false) ||
        (line?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [holds, status, channel, query, linesById]);

  const counts = useMemo(() => {
    let active = 0;
    let converted = 0;
    let expired = 0;
    let released = 0;
    for (const h of holds) {
      if (h.status === 'active') active++;
      else if (h.status === 'converted') converted++;
      else if (h.status === 'expired') expired++;
      else released++;
    }
    return { active, converted, expired, released };
  }, [holds]);

  async function onConvert(id: string) {
    setError(null);
    try {
      await convertHold(store, id, me);
      setToast('Hold converted to sale and stock decremented.');
      await state.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to convert hold.');
    }
  }

  async function onRelease(id: string) {
    setError(null);
    try {
      await releaseHold(store, id, me);
      setToast('Hold released.');
      await state.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to release hold.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Brass tags" subtitle="Complete ledger of active, converted, expired, and released cart holds." />

      <DataState state={state} isEmpty={(d) => d.holds.length === 0}>
        {() => (
          <>
        <StatStrip columns={4}>
          <Stat label="Active holds" value={counts.active} tone="brand" />
          <Stat label="Converted" value={counts.converted} tone="ok" />
          <Stat label="Expired" value={counts.expired} tone="warn" />
          <Stat label="Released" value={counts.released} />
        </StatStrip>

        {error && <InlineError error={error} />}

        <Toolbar>
          <SearchInput value={query} onChange={setQuery} label="Search holds" placeholder="Customer or SKU…" />
          <FilterSelect
            label="Status"
            value={status}
            onChange={(v) => setStatus(v as 'all' | HoldStatus)}
            options={[
              { value: 'all', label: 'All' },
              { value: 'active', label: 'Active' },
              { value: 'converted', label: 'Converted' },
              { value: 'expired', label: 'Expired' },
              { value: 'released', label: 'Released' },
            ]}
          />
          <FilterSelect
            label="Channel"
            value={channel}
            onChange={(v) => setChannel(v as 'all' | HoldChannel)}
            options={[
              { value: 'all', label: 'All' },
              { value: 'web', label: 'Web' },
              { value: 'marketplace', label: 'Marketplace' },
            ]}
          />
        </Toolbar>

        <TableWrap label="Brass tags hold ledger" maxHeight="560px">
          <Table density="compact" stickyHeader>
            <thead>
              <tr>
                <Th>Customer</Th>
                <Th>SKU</Th>
                <Th>Channel</Th>
                <Th numeric>Qty</Th>
                <Th>Status</Th>
                <Th numeric>Timer</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 120).map((h) => {
                const line = linesById.get(h.stockId);
                const live = isHoldLive(h, nowMs);
                return (
                  <Tr key={h.id}>
                    <Td className="font-mono text-xs">{h.customerRef}</Td>
                    <Td>
                      <span className="font-mono text-xs">{line?.sku ?? '—'}</span>{' '}
                      <span className="text-muted">{line?.name}</span>
                    </Td>
                    <Td>{h.channel}</Td>
                    <Td numeric>{h.qty}</Td>
                    <Td>
                      <Badge tone={statusTone[h.status]}>{h.status}</Badge>
                    </Td>
                    <Td numeric>
                      {live ? formatDurationMs(new Date(h.expiresAt).getTime() - nowMs) : '—'}
                    </Td>
                    <Td>
                      {h.status === 'active' && (
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                            onClick={() => onConvert(h.id)}
                          >
                            Convert
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<Unlock className="h-3.5 w-3.5" />}
                            onClick={() => onRelease(h.id)}
                          >
                            Release
                          </Button>
                        </div>
                      )}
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

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </div>
  );
}
