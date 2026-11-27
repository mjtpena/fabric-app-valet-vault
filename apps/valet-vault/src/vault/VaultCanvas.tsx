/** Default export so Three.js is lazy-loaded out of the main bundle. */
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { useThemeColors } from '@x10/shared/ui';

import type { StockSnapshot } from '../domain/rules';
import type { VaultLens, VaultRole } from '../domain/today';
import { VaultScene } from './VaultScene';
import { buildVaultPalette } from './theme';

export interface VaultApi {
  zoom(factor: number): void;
}

export interface VaultCanvasProps {
  snapshots: StockSnapshot[];
  lens: VaultLens;
  role: VaultRole;
  focusId: string | null;
  shiftPx: number;
  reduced: boolean;
  label: string;
  onPick(id: string | null): void;
  onError(message: string): void;
  apiRef?: Ref<VaultApi | null>;
}

export default function VaultCanvas({
  snapshots,
  lens,
  role,
  focusId,
  shiftPx,
  reduced,
  label,
  onPick,
  onError,
  apiRef,
}: VaultCanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const scene = useRef<VaultScene | null>(null);
  const [ready, setReady] = useState(false);
  const colors = useThemeColors();

  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const errRef = useRef(onError);
  errRef.current = onError;

  useEffect(() => {
    const s = new VaultScene(host.current!, overlay.current!, {
      onPick: (id) => pickRef.current(id),
      onHover: () => undefined,
      onReady: () => setReady(true),
      onError: (msg) => errRef.current(msg),
    });
    scene.current = s;
    return () => {
      s.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.setTheme(buildVaultPalette(colors));
  }, [colors]);

  useEffect(() => {
    scene.current?.setData(snapshots, lens, role);
  }, [snapshots, lens, role]);

  useEffect(() => {
    scene.current?.setFocus(focusId);
  }, [focusId]);

  useEffect(() => {
    scene.current?.setShift(shiftPx);
  }, [shiftPx]);

  useEffect(() => {
    scene.current?.setReduced(reduced);
  }, [reduced]);

  useImperativeHandle(apiRef, () => ({ zoom: (f: number) => scene.current?.zoom(f) }), []);

  return (
    <div
      ref={host}
      role="group"
      aria-label={label}
      className="absolute inset-0 overflow-hidden"
      data-testid="vault-canvas"
      data-renderer="webgl"
      data-ready={ready ? 'true' : 'false'}
    >
      <div ref={overlay} className="pointer-events-none absolute inset-0 overflow-hidden" />
    </div>
  );
}
