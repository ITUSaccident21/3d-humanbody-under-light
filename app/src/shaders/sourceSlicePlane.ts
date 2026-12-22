import * as THREE from 'three';

export type SourceSliceMode = 'off' | 'ct' | 'rgb';

interface SliceChannelMeta {
  readonly file: string;
  readonly dtype: string;
  readonly components: number;
  readonly compression: string;
  readonly bytes_compressed: number;
  readonly bytes_uncompressed: number;
  readonly sha256: string;
}

export interface SioSlicesMeta {
  readonly frame_id: string;
  readonly source_doi: string;
  readonly license: string;
  readonly roi_min_ijk: readonly [number, number, number];
  readonly roi_max_ijk: readonly [number, number, number];
  readonly roi_dims_ijk: readonly [number, number, number];
  readonly roi_slice_numbers: readonly [number, number];
  readonly spacing_m: readonly [number, number, number];
  readonly matrix_world_m_to_roi_uvw_row_major: readonly (readonly number[])[];
  readonly channels: {
    readonly frozen_ct: SliceChannelMeta;
    readonly cryosection_rgb: SliceChannelMeta;
  };
}

export interface SliceLoadTimings {
  metaMs: number;
  ctMs: number | null;
  rgbMs: number | null;
}

export interface SourceSliceController {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly timings: SliceLoadTimings;
  ensureMeta(): Promise<SioSlicesMeta>;
  setMode(mode: SourceSliceMode): Promise<void>;
  setOpacity(alpha: number): void;
  getMode(): SourceSliceMode;
  update(clipEnabled: boolean, clipPlane: THREE.Vector4): void;
  dispose(): void;
}

async function fetchGunzipBytes(url: string, expectedBytes: number): Promise<Uint8Array> {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Không thể tải lát nguồn SIO từ ${url} (HTTP ${response.status}).`);
  }
  const raw = new Uint8Array(await response.arrayBuffer());
  // Static servers (e.g. vite preview / sirv) may send Content-Encoding: gzip so the browser already decompressed the payload.
  if (raw.byteLength === expectedBytes) {
    return raw;
  }
  if (raw.byteLength >= 2 && raw[0] === 0x1f && raw[1] === 0x8b) {
    const decompressedStream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
    const out = new Uint8Array(await new Response(decompressedStream).arrayBuffer());
    if (out.byteLength !== expectedBytes) {
      throw new Error(`Kích thước giải nén ${url} là ${out.byteLength} bytes, kỳ vọng ${expectedBytes}.`);
    }
    return out;
  }
  throw new Error(`Kích thước dữ liệu ${url} là ${raw.byteLength} bytes, kỳ vọng ${expectedBytes}.`);
}

function createDummy3DTexture(rgba: boolean): THREE.Data3DTexture {
  const data = rgba ? new Uint8Array([0, 0, 0, 255]) : new Uint8Array([0]);
  const tex = new THREE.Data3DTexture(data, 1, 1, 1);
  tex.format = rgba ? THREE.RGBAFormat : THREE.RedFormat;
  tex.type = THREE.UnsignedByteType;
  tex.unpackAlignment = 1;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Unlit WebGL2 Data3DTexture source slice plane aligned strictly to the active clipping plane.
 * Ref: [VIO04]/[PRE13], literature/02_medical_visualization/NOTES_Medical_Visualization_Rendering.md §5;
 *      docs/STATE.md (separates unlit voxel source verification from direct lighting & shadow map).
 */
export function createSourceSlicePlane(scene: THREE.Scene, basePath = '/assets/sio'): SourceSliceController {
  const dummyCt = createDummy3DTexture(false);
  const dummyRgb = createDummy3DTexture(true);
  let ctTex: THREE.Data3DTexture | null = null;
  let rgbTex: THREE.Data3DTexture | null = null;
  let meta: SioSlicesMeta | null = null;
  let metaPromise: Promise<SioSlicesMeta> | null = null;
  let ctPromise: Promise<void> | null = null;
  let rgbPromise: Promise<void> | null = null;
  let currentMode: SourceSliceMode = 'off';

  const timings: SliceLoadTimings = { metaMs: 0, ctMs: null, rgbMs: null };
  const worldToRoiUvw = new THREE.Matrix4();

  const material = new THREE.ShaderMaterial({
    name: 'SioUnlitSourceSlice',
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    uniforms: {
      uWorldToRoiUvw: { value: worldToRoiUvw },
      uCtVol: { value: dummyCt },
      uRgbVol: { value: dummyRgb },
      uChannel: { value: 0 }, // 1 = Frozen CT, 2 = Cryosection RGB
      uOpacity: { value: 0.92 },
    },
    vertexShader: `
      out vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      precision highp float;
      precision highp sampler3D;
      in vec3 vWorld;
      uniform mat4 uWorldToRoiUvw;
      uniform sampler3D uCtVol;
      uniform sampler3D uRgbVol;
      uniform int uChannel;
      uniform float uOpacity;
      out vec4 fragColor;

      void main() {
        vec3 uvw = (uWorldToRoiUvw * vec4(vWorld, 1.0)).xyz;
        if (any(lessThan(uvw, vec3(0.0))) || any(greaterThan(uvw, vec3(1.0)))) discard;

        // Subtle cyan ROI boundary frame so alignment with GLB cut edges is immediately readable
        vec3 edgeDist = min(uvw, vec3(1.0) - uvw);
        float minEdge = min(edgeDist.x, min(edgeDist.y, edgeDist.z));
        if (minEdge < 0.0055) {
          fragColor = vec4(0.32, 0.86, 0.80, clamp(uOpacity + 0.08, 0.0, 1.0));
          return;
        }

        // Unlit direct voxel readout (no scene lights, no shadows, no tone mapping distortion)
        vec3 col = uChannel == 2
          ? texture(uRgbVol, uvw).rgb
          : vec3(texture(uCtVol, uvw).r);
        fragColor = vec4(col, uOpacity);
      }`,
  });

  const geometry = new THREE.PlaneGeometry(0.45, 0.45);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'SIO_Source_Slice_Plane';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  scene.add(mesh);

  const plane = new THREE.Plane();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const roiCenter = new THREE.Vector3(0.024, 0.222, 0.01);
  const roiUvwToWorld = new THREE.Matrix4();

  async function ensureMeta(): Promise<SioSlicesMeta> {
    if (meta) return meta;
    if (!metaPromise) {
      metaPromise = (async () => {
        const t0 = performance.now();
        const res = await fetch(`${basePath}/heart_sio_slices.json`, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`Không thể tải ${basePath}/heart_sio_slices.json (HTTP ${res.status}).`);
        const parsed = (await res.json()) as SioSlicesMeta;
        const rows = parsed.matrix_world_m_to_roi_uvw_row_major;
        worldToRoiUvw.set(
          rows[0][0], rows[0][1], rows[0][2], rows[0][3],
          rows[1][0], rows[1][1], rows[1][2], rows[1][3],
          rows[2][0], rows[2][1], rows[2][2], rows[2][3],
          rows[3][0], rows[3][1], rows[3][2], rows[3][3],
        );
        roiUvwToWorld.copy(worldToRoiUvw).invert();
        roiCenter.set(0.5, 0.5, 0.5).applyMatrix4(roiUvwToWorld);
        timings.metaMs = Math.round(performance.now() - t0);
        meta = parsed;
        return parsed;
      })();
    }
    return metaPromise;
  }

  async function ensureCt(): Promise<void> {
    if (ctTex) return;
    if (!ctPromise) {
      ctPromise = (async () => {
        const m = await ensureMeta();
        const t0 = performance.now();
        const ch = m.channels.frozen_ct;
        const raw = await fetchGunzipBytes(`${basePath}/${ch.file}`, ch.bytes_uncompressed);
        const [ni, nj, nk] = m.roi_dims_ijk;
        const tex = new THREE.Data3DTexture(raw, ni, nj, nk);
        tex.format = THREE.RedFormat;
        tex.type = THREE.UnsignedByteType;
        tex.unpackAlignment = 1;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.wrapR = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        ctTex = tex;
        material.uniforms.uCtVol.value = tex;
        timings.ctMs = Math.round(performance.now() - t0);
      })();
    }
    return ctPromise;
  }

  async function ensureRgb(): Promise<void> {
    if (rgbTex) return;
    if (!rgbPromise) {
      rgbPromise = (async () => {
        const m = await ensureMeta();
        const t0 = performance.now();
        const ch = m.channels.cryosection_rgb;
        const rgb = await fetchGunzipBytes(`${basePath}/${ch.file}`, ch.bytes_uncompressed);
        const [ni, nj, nk] = m.roi_dims_ijk;
        const nVox = ni * nj * nk;
        // WebGL2 / Three.js r181 requires RGBAFormat for 8-bit 3D color textures.
        const rgba = new Uint8Array(nVox * 4);
        for (let i = 0, j = 0; i < rgb.byteLength; i += 3, j += 4) {
          rgba[j] = rgb[i];
          rgba[j + 1] = rgb[i + 1];
          rgba[j + 2] = rgb[i + 2];
          rgba[j + 3] = 255;
        }
        const tex = new THREE.Data3DTexture(rgba, ni, nj, nk);
        tex.format = THREE.RGBAFormat;
        tex.type = THREE.UnsignedByteType;
        tex.unpackAlignment = 1;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.wrapR = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        rgbTex = tex;
        material.uniforms.uRgbVol.value = tex;
        timings.rgbMs = Math.round(performance.now() - t0);
      })();
    }
    return rgbPromise;
  }

  return {
    mesh,
    timings,
    ensureMeta,
    async setMode(mode: SourceSliceMode) {
      currentMode = mode;
      if (mode === 'off') {
        material.uniforms.uChannel.value = 0;
        mesh.visible = false;
        return;
      }
      if (mode === 'ct') {
        await ensureCt();
        if (currentMode === 'ct') material.uniforms.uChannel.value = 1;
      } else {
        await ensureRgb();
        if (currentMode === 'rgb') material.uniforms.uChannel.value = 2;
      }
    },
    setOpacity(alpha: number) {
      material.uniforms.uOpacity.value = Math.max(0, Math.min(1, alpha));
    },
    getMode() {
      return currentMode;
    },
    update(clipEnabled: boolean, clipPlane: THREE.Vector4) {
      const ready = (currentMode === 'ct' && ctTex !== null) || (currentMode === 'rgb' && rgbTex !== null);
      mesh.visible = clipEnabled && ready;
      if (!mesh.visible) return;
      plane.normal.set(clipPlane.x, clipPlane.y, clipPlane.z);
      plane.constant = clipPlane.w;
      plane.projectPoint(roiCenter, mesh.position);
      // Offset 0.15 mm toward the kept half-space so GLB cut edge renders crisply over the unlit slice without Z-fighting.
      mesh.position.addScaledVector(plane.normal, -0.00015);
      mesh.quaternion.setFromUnitVectors(zAxis, plane.normal);
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      dummyCt.dispose();
      dummyRgb.dispose();
      ctTex?.dispose();
      rgbTex?.dispose();
    },
  };
}
