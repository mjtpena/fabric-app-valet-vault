import { useThemeColors } from '@x10/shared/ui';

import type { StockSnapshot } from '../domain/rules';
import type { VaultLens, VaultRole } from '../domain/today';
import { buildVaultPalette, lensColor, lensMetricLabel, roleOpacity } from './theme';

export interface VaultSvgProps {
  snapshots: StockSnapshot[];
  lens: VaultLens;
  role: VaultRole;
  focusId: string | null;
  label: string;
  onPick(id: string | null): void;
}

/**
 * Architectural SVG elevation fallback for the brass locker bank.
 * Rendered when WebGL is disabled (?nowebgl), unavailable, or reduced-motion is preferred.
 */
export function VaultSvg({ snapshots, lens, role, focusId, label, onPick }: VaultSvgProps) {
  const colors = useThemeColors();
  const p = buildVaultPalette(colors);

  const colsPerRow = 8;
  const colW = 104;
  const colH = 224;
  const gapX = 14;
  const gapY = 30;
  const padX = 28;
  const padY = 26;
  const viewW = padX * 2 + colsPerRow * colW + (colsPerRow - 1) * gapX;
  const viewH = padY * 2 + 2 * colH + gapY + 12;

  return (
    <div
      className="flex h-full w-full items-center justify-center p-4 pb-16 pt-14 md:w-[calc(100%-var(--side-w,0px))]"
      data-testid="vault-svg"
      data-renderer="svg"
    >
      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        role="img"
        aria-label={label}
        className="max-h-full w-full max-w-[1040px] select-none"
      >
        <defs>
          <linearGradient id="vv-oak" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.oak} />
            <stop offset="100%" stopColor={p.oakDark} />
          </linearGradient>
          <linearGradient id="vv-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p.brassLight} />
            <stop offset="100%" stopColor={p.brass} />
          </linearGradient>
          <radialGradient id="vv-lamp" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor={p.lampGlow} />
            <stop offset="100%" stopColor={p.lampWarm} stopOpacity="0.65" />
          </radialGradient>
        </defs>

        {snapshots.map((snap, idx) => {
          const row = Math.floor(idx / colsPerRow);
          const col = idx % colsPerRow;
          const x = padX + col * (colW + gapX);
          const y = padY + row * (colH + gapY);
          const lc = lensColor(snap, lens, p);
          const opacity = roleOpacity(snap, role, focusId);
          const isFocused = focusId === snap.line.id;

          const totalSlots = 8;
          const sellable = Math.max(1, snap.atp.sellable);
          const heldSlots = Math.min(totalSlots, Math.round((snap.activeHoldQty / sellable) * totalSlots));
          const freeSlots = Math.min(
            totalSlots - heldSlots,
            Math.max(snap.atp.atpTotal > 0 ? 1 : 0, Math.round((snap.atp.atpTotal / sellable) * totalSlots)),
          );

          return (
            <g
              key={snap.line.id}
              transform={`translate(${x}, ${y})`}
              opacity={opacity}
              role="button"
              tabIndex={0}
              aria-label={`${snap.line.name} (${snap.line.sku}), ${lensMetricLabel(snap, lens)}`}
              data-testid="locker-column"
              data-sku={snap.line.sku}
              data-risk={snap.risk}
              className="cursor-pointer focus:outline-none"
              onClick={() => onPick(isFocused ? null : snap.line.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPick(isFocused ? null : snap.line.id);
                }
              }}
            >
              {/* Focus halo */}
              {isFocused && (
                <rect
                  x={-4}
                  y={-4}
                  width={colW + 8}
                  height={colH + 8}
                  rx={10}
                  fill="none"
                  stroke={lc}
                  strokeWidth={2.5}
                />
              )}

              {/* Oak column cabinet */}
              <rect x={0} y={14} width={colW} height={colH - 14} rx={6} fill="url(#vv-oak)" stroke={p.brass} strokeWidth={1.2} />

              {/* Lens-lit brass crown header */}
              <rect x={-2} y={8} width={colW + 4} height={14} rx={3} fill={lc} />
              <text
                x={colW / 2}
                y={4}
                textAnchor="middle"
                fill={p.ink}
                fontSize={10}
                fontFamily="var(--font-mono)"
                fontWeight={600}
              >
                {snap.line.sku.replace('VV-', '')} · {lensMetricLabel(snap, lens)}
              </text>

              {/* Oversell pressure amber/red latch lamp */}
              {(snap.risk === 'critical' || snap.atp.atpTotal === 0) && (
                <circle cx={colW - 10} cy={15} r={4.5} fill={p.bad} stroke={p.lampGlow} strokeWidth={1.2} />
              )}

              {/* 8 numbered cubbies (4 rows x 2 cols) */}
              {Array.from({ length: totalSlots }, (_, slot) => {
                const r = Math.floor(slot / 2);
                const c = slot % 2;
                const cx = 10 + c * 44;
                const cy = 28 + r * 32;
                const cw = 38;
                const ch = 26;

                if (slot < heldSlots) {
                  // Latched brass door with countdown ring
                  return (
                    <g key={slot}>
                      <rect x={cx} y={cy} width={cw} height={ch} rx={3} fill="url(#vv-brass)" stroke={p.oakDark} strokeWidth={0.8} />
                      <circle cx={cx + cw / 2} cy={cy + ch / 2} r={7.5} fill={p.dialTrack} />
                      <circle
                        cx={cx + cw / 2}
                        cy={cy + ch / 2}
                        r={5.5}
                        fill="none"
                        stroke={p.dialGlow}
                        strokeWidth={2}
                        strokeDasharray="24 12"
                      />
                    </g>
                  );
                }

                if (slot < heldSlots + freeSlots) {
                  // Free open cubby with soft interior lamp
                  return (
                    <g key={slot}>
                      <rect x={cx} y={cy} width={cw} height={ch} rx={3} fill="url(#vv-lamp)" stroke={p.oakDark} strokeWidth={0.8} />
                      <circle cx={cx + cw / 2} cy={cy + 6} r={2} fill={p.lampGlow} />
                    </g>
                  );
                }

                // Empty/depleted cubby recess
                return (
                  <rect
                    key={slot}
                    x={cx}
                    y={cy}
                    width={cw}
                    height={ch}
                    rx={3}
                    fill={p.cageFill}
                    opacity={0.75}
                    stroke={p.oakDark}
                    strokeWidth={0.6}
                  />
                );
              })}

              {/* Barred safety-stock cage at the bottom */}
              <rect x={8} y={160} width={colW - 16} height={54} rx={3} fill={p.cageFill} stroke={p.cageBar} strokeWidth={1} />
              {[0, 1, 2, 3, 4, 5].map((bar) => (
                <line
                  key={bar}
                  x1={16 + bar * 14.5}
                  y1={160}
                  x2={16 + bar * 14.5}
                  y2={214}
                  stroke={p.cageBar}
                  strokeWidth={2}
                />
              ))}
              <text
                x={colW / 2}
                y={192}
                textAnchor="middle"
                fill={p.lampGlow}
                fontSize={10}
                fontFamily="var(--font-mono)"
                fontWeight={600}
              >
                SAFE {snap.line.safetyStock}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
