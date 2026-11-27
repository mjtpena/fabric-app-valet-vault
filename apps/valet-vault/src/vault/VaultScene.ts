import * as THREE from 'three';

import type { StockSnapshot } from '../domain/rules';
import type { VaultLens, VaultRole } from '../domain/today';
import { lensColor, lensMetricLabel, roleOpacity, type VaultPalette } from './theme';

interface ColumnEntry {
  id: string;
  sku: string;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  crownMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial | null;
  dialRings: { mesh: THREE.Mesh; phase: number }[];
  anchorWorld: THREE.Vector3;
  labelEl: HTMLDivElement;
}

export interface VaultSceneCallbacks {
  onPick(id: string | null): void;
  onHover(id: string | null): void;
  onReady(): void;
  onError(message: string): void;
}

/**
 * Pure Three.js renderer for the Valet Vault brass locker bank.
 * Two gently curved oak-and-brass gallery rows (8 front, 8 elevated back) so all 16 SKUs stay legible.
 */
export class VaultScene {
  private host: HTMLDivElement;
  private overlay: HTMLDivElement;
  private cb: VaultSceneCallbacks;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 16 / 10, 0.1, 140);
  private bankGroup = new THREE.Group();
  private floorMesh: THREE.Mesh | null = null;
  private ambientLight = new THREE.AmbientLight(0xfff0d8, 0.85);
  private keyLight = new THREE.DirectionalLight(0xffe7c2, 1.35);
  private rimLight = new THREE.DirectionalLight(0xd9b890, 0.55);

  private entries = new Map<string, ColumnEntry>();
  private snapshots: StockSnapshot[] = [];
  private palette: VaultPalette | null = null;
  private lens: VaultLens = 'oversell';
  private role: VaultRole = 'merchandiser';
  private focusId: string | null = null;
  private hoverId: string | null = null;
  private shiftPx = 0;
  private reduced = false;

  // Camera state
  private targetLook = new THREE.Vector3(0, 1.9, 0);
  private currentLook = new THREE.Vector3(0, 1.9, 0);
  private targetPos = new THREE.Vector3(0, 6.8, 19.6);
  private currentPos = new THREE.Vector3(0, 6.8, 19.6);
  private defaultPos = new THREE.Vector3(0, 6.8, 19.6);
  private defaultLook = new THREE.Vector3(0, 1.9, 0);
  private zoomFactor = 1;

  // Pointer interaction
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private dragging = false;
  private dragMoved = false;
  private lastX = 0;
  private lastY = 0;
  private orbitYaw = 0;
  private orbitPitch = 0;

  private raf = 0;
  private startTime = performance.now();
  private disposed = false;
  private resizeObs: ResizeObserver | null = null;

  constructor(host: HTMLDivElement, overlay: HTMLDivElement, cb: VaultSceneCallbacks) {
    this.host = host;
    this.overlay = overlay;
    this.cb = cb;

    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      host.prepend(renderer.domElement);
      this.renderer = renderer;
    } catch (e) {
      cb.onError(e instanceof Error ? e.message : 'WebGL unavailable');
      return;
    }

    this.scene.add(this.ambientLight);
    this.keyLight.position.set(8, 16, 12);
    this.scene.add(this.keyLight);
    this.rimLight.position.set(-10, 9, -8);
    this.scene.add(this.rimLight);
    this.scene.add(this.bankGroup);

    // Vault travertine / dark slate floor plane
    const floorGeo = new THREE.PlaneGeometry(44, 28);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x261f1a, roughness: 0.85, metalness: 0.08 });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = 0;
    this.scene.add(this.floorMesh);

    this.resize();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    document.addEventListener('visibilitychange', this.onVisibility);

    this.cb.onReady();
    this.loop();
  }

  setTheme(palette: VaultPalette) {
    this.palette = palette;
    this.scene.background = null;
    if (this.floorMesh) {
      const mat = this.floorMesh.material as THREE.MeshStandardMaterial;
      mat.color.set(palette.floor);
    }
    this.ambientLight.intensity = palette.dark ? 0.65 : 1.05;
    this.keyLight.intensity = palette.dark ? 1.25 : 1.45;
    this.rebuildColumns();
  }

  setData(snapshots: StockSnapshot[], lens: VaultLens, role: VaultRole) {
    const structureChanged =
      snapshots.length !== this.snapshots.length ||
      snapshots.some((s, i) => {
        const prev = this.snapshots[i];
        return (
          !prev ||
          prev.line.id !== s.line.id ||
          prev.atp.atpTotal !== s.atp.atpTotal ||
          prev.activeHoldQty !== s.activeHoldQty ||
          prev.line.safetyStock !== s.line.safetyStock
        );
      });

    this.snapshots = snapshots;
    this.lens = lens;
    this.role = role;

    if (structureChanged || this.entries.size === 0) {
      this.rebuildColumns();
    } else {
      this.updateAppearance();
    }
  }

  setFocus(id: string | null) {
    this.focusId = id;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    if (!id) {
      this.targetPos.copy(this.defaultPos).multiplyScalar(this.zoomFactor);
      this.targetLook.copy(this.defaultLook);
    } else {
      const entry = this.entries.get(id);
      if (entry) {
        const p = entry.anchorWorld;
        this.targetLook.set(p.x, p.y - 1.3, p.z);
        this.targetPos.set(p.x * 0.72, p.y + 1.1, p.z + 6.4);
      }
    }
    this.updateAppearance();
  }

  setShift(px: number) {
    this.shiftPx = px;
    this.applyViewOffset();
  }

  setReduced(reduced: boolean) {
    this.reduced = reduced;
  }

  zoom(factor: number) {
    this.zoomFactor = Math.max(0.65, Math.min(1.5, this.zoomFactor * factor));
    if (!this.focusId) {
      this.targetPos.copy(this.defaultPos).multiplyScalar(this.zoomFactor);
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    if (this.renderer) {
      const el = this.renderer.domElement;
      el.removeEventListener('pointerdown', this.onPointerDown);
      el.removeEventListener('wheel', this.onWheel);
      this.renderer.dispose();
      el.remove();
    }
    this.clearColumns();
  }

  private clearColumns() {
    while (this.bankGroup.children.length > 0) {
      const child = this.bankGroup.children[0];
      this.bankGroup.remove(child);
    }
    this.overlay.innerHTML = '';
    this.entries.clear();
  }

  private rebuildColumns() {
    if (!this.palette || this.snapshots.length === 0) return;
    this.clearColumns();
    const p = this.palette;

    const oakMat = new THREE.MeshStandardMaterial({ color: p.oak, roughness: 0.72, metalness: 0.08 });
    const oakDarkMat = new THREE.MeshStandardMaterial({ color: p.oakDark, roughness: 0.82, metalness: 0.05 });
    const brassMat = new THREE.MeshStandardMaterial({ color: p.brass, roughness: 0.34, metalness: 0.78 });
    const cageBarMat = new THREE.MeshStandardMaterial({ color: p.cageBar, roughness: 0.4, metalness: 0.7 });
    const cageFillMat = new THREE.MeshStandardMaterial({ color: p.cageFill, roughness: 0.9, metalness: 0.1 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: p.lampGlow,
      emissive: new THREE.Color(p.lampWarm),
      emissiveIntensity: p.dark ? 0.95 : 0.45,
      roughness: 0.3,
    });
    const dialMat = new THREE.MeshStandardMaterial({
      color: p.dialGlow,
      emissive: new THREE.Color(p.dialGlow),
      emissiveIntensity: p.dark ? 1.0 : 0.55,
      roughness: 0.25,
    });

    const colW = 1.28;
    const colD = 0.92;
    const perRow = 8;
    const spacingX = 1.62;

    this.snapshots.forEach((snap, idx) => {
      const row = idx < perRow ? 0 : 1; // 0 = front, 1 = elevated back
      const col = idx % perRow;
      const offset = col - (perRow - 1) / 2;
      const x = offset * spacingX;
      const z = row === 0 ? 1.35 + Math.abs(offset) * 0.14 : -1.95 + Math.abs(offset) * 0.14;
      const baseY = row === 0 ? 0 : 0.75;

      const group = new THREE.Group();
      group.position.set(x, baseY, z);
      // Slight inward curve toward camera
      group.rotation.y = -offset * 0.045;

      const colHeight = 3.55;

      // Oak cabinet carcass
      const carcass = new THREE.Mesh(new THREE.BoxGeometry(colW, colHeight, colD), oakMat);
      carcass.position.y = colHeight / 2;
      group.add(carcass);

      // Recessed dark interior backplane
      const recess = new THREE.Mesh(new THREE.BoxGeometry(colW - 0.14, colHeight - 0.3, 0.08), oakDarkMat);
      recess.position.set(0, colHeight / 2, colD / 2 - 0.04);
      group.add(recess);

      // Bottom barred safety-stock cage (height 0.78)
      const cageH = 0.78;
      const cageBox = new THREE.Mesh(new THREE.BoxGeometry(colW - 0.16, cageH, 0.22), cageFillMat);
      cageBox.position.set(0, cageH / 2 + 0.08, colD / 2 - 0.06);
      group.add(cageBox);

      // Safety stock blocks visible behind the bars
      const safeBlocks = Math.min(4, Math.max(1, Math.round(snap.line.safetyStock / 3)));
      for (let b = 0; b < safeBlocks; b++) {
        const blk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.32, 0.12), brassMat);
        blk.position.set(-0.32 + b * 0.21, 0.32, colD / 2 - 0.05);
        group.add(blk);
      }

      // 5 vertical brass cage bars
      for (let b = 0; b < 5; b++) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, cageH, 6), cageBarMat);
        bar.position.set(-0.44 + b * 0.22, cageH / 2 + 0.08, colD / 2 + 0.04);
        group.add(bar);
      }

      // Cubby grid above cage: 4 rows x 2 cols = 8 visible cubby doors/recesses
      const totalSlots = 8;
      const sellable = Math.max(1, snap.atp.sellable);
      const heldSlots = Math.min(totalSlots, Math.round((snap.activeHoldQty / sellable) * totalSlots));
      const freeSlots = Math.min(totalSlots - heldSlots, Math.max(snap.atp.atpTotal > 0 ? 1 : 0, Math.round((snap.atp.atpTotal / sellable) * totalSlots)));

      const dialRings: { mesh: THREE.Mesh; phase: number }[] = [];
      for (let slot = 0; slot < totalSlots; slot++) {
        const r = Math.floor(slot / 2);
        const c = slot % 2;
        const sx = c === 0 ? -0.27 : 0.27;
        const sy = 1.15 + r * 0.56;

        if (slot < heldSlots) {
          // Latched brass door with glowing countdown ring
          const door = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.06), brassMat);
          door.position.set(sx, sy, colD / 2 + 0.01);
          group.add(door);

          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 18, Math.PI * 1.45), dialMat);
          ring.position.set(sx, sy, colD / 2 + 0.05);
          group.add(ring);
          dialRings.push({ mesh: ring, phase: idx * 0.7 + slot * 0.5 });
        } else if (slot < heldSlots + freeSlots) {
          // Open cubby with warm interior lamp glow
          const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.04), lampMat);
          lamp.position.set(sx, sy, colD / 2 - 0.01);
          group.add(lamp);
        }
      }

      // Lens-colored brass crown bar
      const lc = lensColor(snap, this.lens, p);
      const crownMat = new THREE.MeshStandardMaterial({
        color: lc,
        emissive: new THREE.Color(lc),
        emissiveIntensity: p.dark ? 0.55 : 0.22,
        roughness: 0.35,
        metalness: 0.4,
      });
      const crown = new THREE.Mesh(new THREE.BoxGeometry(colW + 0.06, 0.18, colD + 0.06), crownMat);
      crown.position.y = colHeight + 0.09;
      group.add(crown);

      // Oversell pressure amber/copper warning lantern on crown for critical SKUs
      let beaconMat: THREE.MeshStandardMaterial | null = null;
      if (snap.risk === 'critical' || snap.atp.atpTotal === 0) {
        beaconMat = new THREE.MeshStandardMaterial({
          color: p.bad,
          emissive: new THREE.Color(p.bad),
          emissiveIntensity: 1.1,
          roughness: 0.2,
        });
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), beaconMat);
        beacon.position.set(0, colHeight + 0.32, colD / 2 - 0.1);
        group.add(beacon);
      }

      // Invisible hit target for crisp raycasting
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(colW + 0.15, colHeight + 0.5, colD + 0.15), hitMat);
      hitMesh.position.y = colHeight / 2 + 0.1;
      hitMesh.userData.stockId = snap.line.id;
      group.add(hitMesh);

      this.bankGroup.add(group);

      // Projected HTML label
      const labelEl = document.createElement('div');
      labelEl.className =
        'absolute -translate-x-1/2 -translate-y-full rounded-md px-1.5 py-0.5 text-[10px] font-mono leading-tight backdrop-blur-sm transition-opacity duration-150 select-none';
      labelEl.style.background = p.dark ? 'rgba(22,19,16,0.78)' : 'rgba(255,252,247,0.86)';
      labelEl.style.color = p.ink;
      labelEl.style.border = `1px solid ${lc}`;
      labelEl.innerHTML = `<span class="font-semibold">${snap.line.sku.replace('VV-', '')}</span> <span style="opacity:0.78">${lensMetricLabel(snap, this.lens)}</span>`;
      this.overlay.appendChild(labelEl);

      this.entries.set(snap.line.id, {
        id: snap.line.id,
        sku: snap.line.sku,
        group,
        hitMesh,
        crownMat,
        beaconMat,
        dialRings,
        anchorWorld: new THREE.Vector3(x, baseY + colHeight + 0.45, z),
        labelEl,
      });
    });

    this.updateAppearance();
  }

  private updateAppearance() {
    if (!this.palette) return;
    const p = this.palette;
    for (const snap of this.snapshots) {
      const entry = this.entries.get(snap.line.id);
      if (!entry) continue;
      const lc = lensColor(snap, this.lens, p);
      entry.crownMat.color.set(lc);
      entry.crownMat.emissive.set(lc);
      const op = roleOpacity(snap, this.role, this.focusId);
      const isHighlight = this.focusId === snap.line.id || this.hoverId === snap.line.id;
      entry.group.scale.setScalar(isHighlight ? 1.04 : 1);
      entry.labelEl.style.opacity = String(isHighlight ? 1 : Math.max(0.35, op));
      entry.labelEl.style.borderColor = lc;
      entry.labelEl.innerHTML = `<span class="font-semibold">${snap.line.sku.replace('VV-', '')}</span> <span style="opacity:0.78">${lensMetricLabel(snap, this.lens)}</span>`;
    }
  }

  private resize() {
    if (!this.renderer) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.applyViewOffset();
  }

  private applyViewOffset() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    if (this.shiftPx > 0) {
      // Shift focal point left by half of side panel width
      this.camera.setViewOffset(w, h, this.shiftPx * 0.56, 0, w, h);
    } else {
      this.camera.clearViewOffset();
    }
  }

  private onVisibility = () => {
    if (!document.hidden && !this.disposed) {
      this.startTime = performance.now();
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    this.dragging = true;
    this.dragMoved = false;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.renderer) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (this.dragging) {
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
      this.orbitYaw = Math.max(-0.55, Math.min(0.55, this.orbitYaw - dx * 0.004));
      this.orbitPitch = Math.max(-0.22, Math.min(0.32, this.orbitPitch + dy * 0.003));
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      return;
    }

    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
      return;
    }
    const hit = this.pickAt(e.clientX, e.clientY);
    if (hit !== this.hoverId) {
      this.hoverId = hit;
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      this.cb.onHover(hit);
      this.updateAppearance();
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.dragging = false;
    if (!this.dragMoved) {
      const hit = this.pickAt(e.clientX, e.clientY);
      this.cb.onPick(hit);
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoom(e.deltaY > 0 ? 1.08 : 0.92);
  };

  private pickAt(clientX: number, clientY: number): string | null {
    if (!this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = Array.from(this.entries.values()).map((e) => e.hitMesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    return (hits[0]?.object.userData.stockId as string | undefined) ?? null;
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden || !this.renderer) return;

    const t = (performance.now() - this.startTime) / 1000;
    const lerpAlpha = this.reduced ? 1 : 0.1;

    // Apply gentle orbit offset around targetLook
    const desiredPos = this.targetPos.clone();
    if (!this.focusId) {
      const rel = desiredPos.clone().sub(this.targetLook);
      rel.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.orbitYaw);
      rel.y = Math.max(2.5, rel.y + this.orbitPitch * 6);
      desiredPos.copy(this.targetLook).add(rel);
    }

    this.currentPos.lerp(desiredPos, lerpAlpha);
    this.currentLook.lerp(this.targetLook, lerpAlpha);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);

    // Subtle festive motion: countdown dials rotate gently & oversell beacons breathe (paused when reduced)
    if (!this.reduced) {
      for (const entry of this.entries.values()) {
        if (entry.beaconMat) {
          entry.beaconMat.emissiveIntensity = 0.75 + 0.55 * Math.sin(t * 3.4);
        }
        for (const d of entry.dialRings) {
          d.mesh.rotation.z = -(t * 0.25 + d.phase);
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.projectLabels();
  };

  private projectLabels() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w <= 0 || h <= 0) return;

    const v = new THREE.Vector3();
    for (const entry of this.entries.values()) {
      v.copy(entry.anchorWorld).project(this.camera);
      if (v.z > 1) {
        entry.labelEl.style.display = 'none';
        continue;
      }
      entry.labelEl.style.display = 'block';
      const sx = (v.x * 0.5 + 0.5) * w;
      const sy = (-v.y * 0.5 + 0.5) * h;
      entry.labelEl.style.left = `${sx}px`;
      entry.labelEl.style.top = `${sy}px`;
    }
  }
}
