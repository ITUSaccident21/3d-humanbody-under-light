import * as THREE from 'three';

/**
 * Runtime loader & cyclic 10-phase interpolator for the CONRAD Cardiac Model v1.1 -> SIO
 * spatially transferred 3D displacement lattice (24x24x24).
 *
 * Ref:
 * - Unberath M., Maier A., Fleischmann D., Hornegger J., Fahrig R. (IEEE ISBI 2015, pp. 739-742)
 *   §2.3: Linear interpolation across 10 cardiac phases for continuous cyclic sampling.
 * - literature/02_medical_visualization/NOTES_Cardiac_Motion_CONRAD_SIO.md.
 */
export interface CardiacMotionMetadata {
  readonly id: string;
  readonly frame_id: string;
  readonly conrad_instance: string;
  readonly amplitude_scale_verified: number;
  readonly phases: number;
  readonly static_reference_phase: number;
  readonly peak_systole_phase: number;
  readonly grid_dims: readonly [number, number, number];
  readonly bounds_min_m: readonly [number, number, number];
  readonly bounds_max_m: readonly [number, number, number];
  readonly quant_scale_m: number;
  readonly max_abs_disp_mm: number;
  readonly binary_url: string;
  readonly binary_bytes: number;
  readonly binary_sha256: string;
}

export interface CardiacDynamicState {
  readonly loaded: boolean;
  readonly playing: boolean;
  readonly phase: number; // [0, 1)
  readonly phasePct: number; // 0..100
  readonly phaseLabelVi: string;
  readonly conradPhaseIndex: number; // continuous 0..10
  readonly speedBpm: number;
  readonly activeDeformation: boolean;
  readonly maxAbsDispMm: number;
}

export interface CardiacMotionUniforms {
  uDynTex: { value: THREE.DataTexture };
  uDynBoundsMin: { value: THREE.Vector3 };
  uDynBoundsMax: { value: THREE.Vector3 };
  uDynMaxAbs: { value: number };
  uDynAmount: { value: number };
}

export function getCardiacPhaseLabelVi(phase01: number): string {
  const pct = Math.round((((phase01 % 1) + 1) % 1) * 100);
  if (pct === 0 || pct === 100) return 'Tĩnh tham chiếu · Cuối tâm trương (ED)';
  if (pct >= 37 && pct <= 43) return 'Tâm thu đỉnh (ES · CONRAD pha 4)';
  if (pct < 37) return 'Pha tâm thu (co bóp)';
  return 'Pha tâm trương (giãn hồi)';
}

export class CardiacMotionField {
  private meta: CardiacMotionMetadata | null = null;
  private rawInt16: Int16Array | null = null;
  private readonly texData: Uint8Array;
  readonly texture: THREE.DataTexture;
  private loaded = false;
  private loadingPromise: Promise<void> | null = null;
  private lastUploadedPhase = -1;
  private maxAbsM = 0.006;

  constructor(private readonly uniforms: CardiacMotionUniforms) {
    // 24x576 RGBA8 2D packed lattice (ix = 0..23, y = iy + iz * 24), neutral 128 = exact 0.0 m displacement
    this.texData = new Uint8Array(24 * 576 * 4);
    for (let i = 0; i < 24 * 576; i++) {
      this.texData[i * 4 + 0] = 128;
      this.texData[i * 4 + 1] = 128;
      this.texData[i * 4 + 2] = 128;
      this.texData[i * 4 + 3] = 255;
    }
    this.texture = new THREE.DataTexture(this.texData, 24, 576, THREE.RGBAFormat, THREE.UnsignedByteType);
    // NearestFilter is mandatory so adjacent iz slices packed along V never bleed across iy=23 / iy=0!
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.generateMipmaps = false;
    this.texture.flipY = false;
    this.texture.needsUpdate = true;
    this.uniforms.uDynTex.value = this.texture;
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  getMetadata(): CardiacMotionMetadata | null {
    return this.meta;
  }

  async load(metaUrl = '/assets/sio/heart_sio_conrad_motion_v1.json'): Promise<void> {
    if (this.loaded) return;
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = (async () => {
      const mRes = await fetch(metaUrl, { cache: 'no-cache' });
      if (!mRes.ok) throw new Error(`Không thể nạp metadata chuyển động CONRAD->SIO (${mRes.status}).`);
      const meta = (await mRes.json()) as CardiacMotionMetadata;
      const bRes = await fetch(meta.binary_url, { cache: 'no-cache' });
      if (!bRes.ok) throw new Error(`Không thể nạp lưới chuyển vị CONRAD->SIO (${bRes.status}).`);
      const buf = await bRes.arrayBuffer();
      const expected = meta.phases * meta.grid_dims[0] * meta.grid_dims[1] * meta.grid_dims[2] * 3 * 2;
      if (buf.byteLength !== expected) {
        throw new Error(`Kích thước tệp chuyển vị không khớp (${buf.byteLength} != ${expected}).`);
      }
      this.meta = meta;
      this.rawInt16 = new Int16Array(buf);
      this.maxAbsM = Math.max(meta.max_abs_disp_mm * 0.001, 1e-6);
      this.uniforms.uDynBoundsMin.value.set(meta.bounds_min_m[0], meta.bounds_min_m[1], meta.bounds_min_m[2]);
      this.uniforms.uDynBoundsMax.value.set(meta.bounds_max_m[0], meta.bounds_max_m[1], meta.bounds_max_m[2]);
      this.uniforms.uDynMaxAbs.value = this.maxAbsM;
      this.loaded = true;
      this.lastUploadedPhase = -1;
    })();
    return this.loadingPromise;
  }

  /**
   * Updates the GPU 24x576 packed 3D displacement texture for a cyclic phase in [0, 1).
   * At phase == 0 (static reference), disables deformation completely (uDynAmount = 0) so
   * geometry matches the QA-approved static heart_sio_display.glb bit-for-bit.
   */
  applyPhase(phase01: number, enableDeformation: boolean): boolean {
    const wrapped = (((phase01 % 1) + 1) % 1);
    if (!enableDeformation || !this.loaded || !this.rawInt16 || !this.meta || wrapped < 1e-5 || wrapped > 1 - 1e-5) {
      this.uniforms.uDynAmount.value = 0.0;
      return false;
    }

    this.uniforms.uDynAmount.value = 1.0;
    if (Math.abs(wrapped - this.lastUploadedPhase) < 1e-6) {
      return true;
    }

    const nPhases = this.meta.phases; // 10
    const fPhase = wrapped * nPhases;
    const p0 = Math.floor(fPhase) % nPhases;
    const p1 = (p0 + 1) % nPhases;
    const alpha = fPhase - Math.floor(fPhase);
    const invAlpha = 1.0 - alpha;

    const stridePhase = 24 * 24 * 24 * 3;
    const off0 = p0 * stridePhase;
    const off1 = p1 * stridePhase;
    const src = this.rawInt16;
    const dst = this.texData;
    const toByte = (this.meta.quant_scale_m / this.maxAbsM) * 127.0;

    // Input binary order is C-contiguous (ix, iy, iz, c); texture layout is u=ix, v=iy + iz*24
    for (let ix = 0; ix < 24; ix++) {
      const ixBase = ix * 576;
      for (let iy = 0; iy < 24; iy++) {
        const ixyBase = ixBase + iy * 24;
        for (let iz = 0; iz < 24; iz++) {
          const sIdx = (ixyBase + iz) * 3;
          const dIdx = ((iy + iz * 24) * 24 + ix) * 4;
          const vx = (src[off0 + sIdx + 0] * invAlpha + src[off1 + sIdx + 0] * alpha) * toByte;
          const vy = (src[off0 + sIdx + 1] * invAlpha + src[off1 + sIdx + 1] * alpha) * toByte;
          const vz = (src[off0 + sIdx + 2] * invAlpha + src[off1 + sIdx + 2] * alpha) * toByte;
          dst[dIdx + 0] = Math.max(1, Math.min(255, Math.round(128 + vx)));
          dst[dIdx + 1] = Math.max(1, Math.min(255, Math.round(128 + vy)));
          dst[dIdx + 2] = Math.max(1, Math.min(255, Math.round(128 + vz)));
        }
      }
    }

    this.texture.needsUpdate = true;
    this.lastUploadedPhase = wrapped;
    return true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
