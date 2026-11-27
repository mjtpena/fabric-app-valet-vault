import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { HelpCircle, Minus, Plus, RotateCcw } from 'lucide-react';
import { useApp } from '@x10/shared/runtime';
import { useAsync, usePolling } from '@x10/shared/lib';
import {
  Dialog,
  IconButton,
  Kbd,
  Legend,
  LensBar,
  StageMessage,
  StagePage,
  TodayPanel,
  useHotkeys,
  useIsDesktop,
  useReducedMotion,
  useThemeColors,
  ViewAsSwitch,
  ViewToggle,
  supportsWebGL,
  type LegendItem,
  type LensOption,
} from '@x10/shared/ui';

import { buildTodayItems, type VaultLens, type VaultRole, type VaultTodayItem } from '../domain/today';
import { loadVaultData } from '../domain/vault';
import type { Schema } from '../model';
import type { VaultApi } from '../vault/VaultCanvas';
import { VaultInspector } from '../vault/VaultInspector';
import { VaultList } from '../vault/VaultList';
import { VaultSvg } from '../vault/VaultSvg';
import { buildVaultPalette } from '../vault/theme';

const VaultCanvas = lazy(() => import('../vault/VaultCanvas'));

const LENSES: LensOption<VaultLens>[] = [
  { value: 'oversell', label: 'Oversell', description: 'Poisson tail P(N > ATP) during checkout' },
  { value: 'atp', label: 'ATP', description: 'Available-to-promise units after safety & holds' },
  { value: 'expiry', label: 'Expiry', description: 'Soonest expiring holds & phantom hoarding' },
  { value: 'safety', label: 'Safety', description: 'Current safety cage vs recommended buffer' },
  { value: 'category', label: 'Category', description: 'Product line grouping' },
];

const ROLES: { value: VaultRole; label: string }[] = [
  { value: 'merchandiser', label: 'Merchandiser' },
  { value: 'ops', label: 'Ops lead' },
];

export function HomePage() {
  const { store } = useApp<Schema>();
  const colors = useThemeColors();
  const palette = useMemo(() => buildVaultPalette(colors), [colors]);
  const reduced = useReducedMotion();
  const isDesktop = useIsDesktop();

  const [view, setView] = useState<'stage' | 'list'>('stage');
  const [lens, setLens] = useState<VaultLens>('oversell');
  const [role, setRole] = useState<VaultRole>('merchandiser');
  const [focusId, setFocusId] = useState<string | null>(null);
  const [sideOpen, setSideOpen] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const apiRef = useRef<VaultApi | null>(null);

  const loader = useCallback(() => loadVaultData(store), [store]);
  const state = useAsync(loader, [loader]);
  usePolling(state.reload, 5000);

  const snapshots = state.data?.snapshots ?? [];
  const today = useMemo(() => buildTodayItems(snapshots, role), [snapshots, role]);
  const focusedSnap = useMemo(
    () => (focusId ? snapshots.find((s) => s.line.id === focusId) ?? null : null),
    [snapshots, focusId],
  );

  const use3D = supportsWebGL() && !webglFailed && !reduced;

  useHotkeys({
    escape: () => {
      if (shortcutsOpen) setShortcutsOpen(false);
      else setFocusId(null);
    },
    'shift+?': () => setShortcutsOpen((o) => !o),
  });

  const legendItems = useMemo<LegendItem[]>(() => {
    switch (lens) {
      case 'oversell':
        return [
          { label: 'Critical (>20%)', color: palette.bad, shape: 'dot' },
          { label: 'Elevated (>5%)', color: palette.warn, shape: 'dot' },
          { label: 'Safe (≤5%)', color: palette.brassLight, shape: 'dot' },
          { label: 'Safety cage', color: palette.cageBar, shape: 'square' },
        ];
      case 'atp':
        return [
          { label: 'Zero ATP', color: palette.bad, shape: 'dot' },
          { label: 'Tight (1–6)', color: palette.warn, shape: 'dot' },
          { label: 'Open cubbies', color: palette.lampWarm, shape: 'square' },
          { label: 'Latched hold', color: palette.brass, shape: 'ring' },
        ];
      case 'expiry':
        return [
          { label: '<3m expiry', color: palette.bad, shape: 'dot' },
          { label: 'Phantom (<25%)', color: palette.warn, shape: 'dot' },
          { label: 'Steady timer', color: palette.info, shape: 'dot' },
        ];
      case 'safety':
        return [
          { label: 'Shortfall ≥4', color: palette.bad, shape: 'dot' },
          { label: 'Shortfall 1–3', color: palette.warn, shape: 'dot' },
          { label: 'Buffered', color: palette.brassLight, shape: 'dot' },
        ];
      case 'category':
        return [
          { label: 'Audio', color: palette.categories.audio, shape: 'square' },
          { label: 'Home', color: palette.categories.home, shape: 'square' },
          { label: 'Apparel', color: palette.categories.apparel, shape: 'square' },
          { label: 'Toys', color: palette.categories.toys, shape: 'square' },
        ];
    }
  }, [lens, palette]);

  const totalAtp = useMemo(() => snapshots.reduce((a, s) => a + s.atp.atpTotal, 0), [snapshots]);
  const totalHeld = useMemo(() => snapshots.reduce((a, s) => a + s.activeHoldQty, 0), [snapshots]);
  const critCount = useMemo(() => snapshots.filter((s) => s.risk === 'critical').length, [snapshots]);

  const handleTodaySelect = (item: VaultTodayItem) => {
    setFocusId(item.stockId);
    setLens(item.targetLens);
    if (view === 'list') setView('stage');
  };

  const stageBg = `radial-gradient(ellipse at 42% 28%, ${palette.bgTop} 0%, ${palette.bgBottom} 100%)`;

  const stageNode =
    state.loading && snapshots.length === 0 ? (
      <StageMessage title="Opening the brass locker bank…">Loading live stock lines and cart holds.</StageMessage>
    ) : state.error ? (
      <StageMessage title="Unable to open vault">{state.error.message}</StageMessage>
    ) : (
      <div className="relative h-full w-full">
        {use3D ? (
          <Suspense
            fallback={
              <VaultSvg
                snapshots={snapshots}
                lens={lens}
                role={role}
                focusId={focusId}
                label="Brass locker bank (loading 3D view)"
                onPick={setFocusId}
              />
            }
          >
            <VaultCanvas
              snapshots={snapshots}
              lens={lens}
              role={role}
              focusId={focusId}
              shiftPx={isDesktop && sideOpen ? 320 : 0}
              reduced={reduced}
              label="Brass locker bank — 16 oak-and-brass SKU locker columns"
              onPick={setFocusId}
              onError={() => setWebglFailed(true)}
              apiRef={apiRef}
            />
          </Suspense>
        ) : (
          <VaultSvg
            snapshots={snapshots}
            lens={lens}
            role={role}
            focusId={focusId}
            label="Brass locker bank — 16 oak-and-brass SKU locker columns"
            onPick={setFocusId}
          />
        )}

        {focusedSnap && (
          <div className="pointer-events-none absolute left-4 top-20 z-20 md:left-6">
            <VaultInspector snapshot={focusedSnap} onClose={() => setFocusId(null)} />
          </div>
        )}
      </div>
    );

  return (
    <>
      <StagePage
        label="Brass locker bank"
        view={view}
        title="The brass locker bank"
        meta={`${snapshots.length} SKUs · ${totalAtp} ATP · ${totalHeld} held · ${critCount} critical`}
        background={stageBg}
        breadcrumb={[
          { label: 'Vault', onClick: () => setFocusId(null) },
          { label: focusedSnap ? focusedSnap.line.sku : 'All 16 lockers' },
        ]}
        topRight={
          <div className="flex items-center gap-1.5">
            {view === 'stage' && use3D && (
              <div className="hidden items-center gap-1 rounded-lg border border-line bg-[var(--glass)] p-0.5 backdrop-blur-md md:flex">
                <IconButton label="Zoom in" icon={<Plus className="h-3.5 w-3.5" />} size="sm" onClick={() => apiRef.current?.zoom(0.86)} />
                <IconButton label="Zoom out" icon={<Minus className="h-3.5 w-3.5" />} size="sm" onClick={() => apiRef.current?.zoom(1.16)} />
                <IconButton label="Reset view" icon={<RotateCcw className="h-3.5 w-3.5" />} size="sm" onClick={() => setFocusId(null)} />
              </div>
            )}
            <IconButton
              label="Keyboard shortcuts"
              icon={<HelpCircle className="h-4 w-4" />}
              size="sm"
              onClick={() => setShortcutsOpen(true)}
            />
            <ViewToggle value={view} onChange={setView} stageLabel="Vault" listLabel="List" glass={view === 'stage'} />
          </div>
        }
        lenses={<LensBar lenses={LENSES} value={lens} onChange={setLens} glass />}
        legend={<Legend title={LENSES.find((l) => l.value === lens)?.label ?? 'Key'} items={legendItems} collapsible />}
        bottomRight={<ViewAsSwitch options={ROLES} value={role} onChange={setRole} glass />}
        sideOpen={sideOpen}
        onSideOpenChange={setSideOpen}
        sideCount={today.length}
        side={
          <TodayPanel
            bare
            title="Today"
            items={today}
            activeId={today.find((t) => t.stockId === focusId)?.id ?? null}
            onSelect={(item) => handleTodaySelect(item as VaultTodayItem)}
          />
        }
        stage={stageNode}
        list={
          <VaultList
            snapshots={snapshots}
            focusId={focusId}
            onSelect={(id) => {
              setFocusId(id);
              setView('stage');
            }}
          />
        }
      />

      <Dialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Keyboard shortcuts">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt><Kbd>1</Kbd>–<Kbd>5</Kbd></dt><dd className="text-muted">Switch lens</dd>
          <dt><Kbd>V</Kbd></dt><dd className="text-muted">Switch View as (Merchandiser / Ops lead)</dd>
          <dt><Kbd>L</Kbd></dt><dd className="text-muted">Toggle Vault / List view</dd>
          <dt><Kbd>Esc</Kbd></dt><dd className="text-muted">Clear focused locker or close dialog</dd>
          <dt><Kbd>?</Kbd></dt><dd className="text-muted">Show or hide this sheet</dd>
        </dl>
      </Dialog>
    </>
  );
}
