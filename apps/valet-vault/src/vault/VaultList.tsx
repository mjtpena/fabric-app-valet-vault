import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, FilterSelect, SearchInput, Table, TableWrap, Td, Th, Toolbar, Tr, type Tone } from '@x10/shared/ui';

import { formatPct, type StockSnapshot } from '../domain/rules';
import type { StockCategory } from '../model';

export interface VaultListProps {
  snapshots: StockSnapshot[];
  focusId: string | null;
  onSelect(id: string): void;
}

type SortKey = 'oversell' | 'atp' | 'sku' | 'holds' | 'safety';

const riskTone: Record<StockSnapshot['risk'], Tone> = {
  ok: 'ok',
  warn: 'warn',
  critical: 'bad',
};

export function VaultList({ snapshots, focusId, onSelect }: VaultListProps) {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'all' | StockCategory>('all');
  const [sort, setSort] = useState<SortKey>('oversell');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snapshots
      .filter((s) => (cat === 'all' ? true : s.line.category === cat))
      .filter((s) => !q || s.line.sku.toLowerCase().includes(q) || s.line.name.toLowerCase().includes(q))
      .sort((a, b) => {
        switch (sort) {
          case 'oversell':
            return b.oversellProb - a.oversellProb;
          case 'atp':
            return a.atp.atpTotal - b.atp.atpTotal;
          case 'holds':
            return b.activeHoldQty - a.activeHoldQty;
          case 'safety':
            return b.safetyDelta - a.safetyDelta;
          case 'sku':
            return a.line.sku.localeCompare(b.line.sku);
        }
      });
  }, [snapshots, query, cat, sort]);

  return (
    <div className="space-y-4" data-testid="vault-list">
      <Toolbar>
        <SearchInput value={query} onChange={setQuery} label="Filter SKUs" placeholder="Search SKU or name…" />
        <FilterSelect
          label="Category"
          value={cat}
          onChange={(v) => setCat(v as 'all' | StockCategory)}
          options={[
            { value: 'all', label: 'All' },
            { value: 'audio', label: 'Audio' },
            { value: 'home', label: 'Home' },
            { value: 'apparel', label: 'Apparel' },
            { value: 'toys', label: 'Toys' },
          ]}
        />
        <FilterSelect
          label="Sort"
          value={sort}
          onChange={(v) => setSort(v as SortKey)}
          options={[
            { value: 'oversell', label: 'Oversell risk' },
            { value: 'atp', label: 'Lowest ATP' },
            { value: 'holds', label: 'Active holds' },
            { value: 'safety', label: 'Safety shortfall' },
            { value: 'sku', label: 'SKU' },
          ]}
        />
      </Toolbar>

      <TableWrap label="Locker bank stock lines">
        <Table stickyHeader>
          <thead>
            <tr>
              <Th>SKU</Th>
              <Th>Item</Th>
              <Th numeric>On hand</Th>
              <Th numeric>Safety (rec)</Th>
              <Th numeric>Held</Th>
              <Th numeric>Web ATP</Th>
              <Th numeric>Mkt ATP</Th>
              <Th numeric>TTL</Th>
              <Th numeric>P(oversell)</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <Tr key={s.line.id} selected={focusId === s.line.id} onClick={() => onSelect(s.line.id)}>
                <Td className="font-mono text-xs">{s.line.sku}</Td>
                <Td>
                  <Link
                    to={`/coat-check?sku=${encodeURIComponent(s.line.sku)}`}
                    className="font-medium text-fg hover:text-accent-11 hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {s.line.name}
                  </Link>
                </Td>
                <Td numeric>{s.line.onHand}</Td>
                <Td numeric>
                  {s.line.safetyStock} <span className="text-muted">({s.recommendedSafety})</span>
                </Td>
                <Td numeric>{s.activeHoldQty}</Td>
                <Td numeric>{s.atp.atpWeb}</Td>
                <Td numeric>{s.atp.atpMarketplace}</Td>
                <Td numeric>{s.adaptiveTtlWebMin}m</Td>
                <Td numeric>{formatPct(s.oversellProb)}</Td>
                <Td>
                  <Badge tone={riskTone[s.risk]}>
                    {s.risk === 'critical' ? 'Critical' : s.risk === 'warn' ? 'Elevated' : 'Safe'}
                  </Badge>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </TableWrap>
    </div>
  );
}
