import { Color, DoubleSide, ShaderMaterial, Vector3, type Texture } from 'three';
import { cardiacDeformVertexChunk } from './cardiacDeformChunk';
import { clipping, type createUniforms } from './commonUniforms';
import { xrayAlpha } from './xrayFresnelShader';

export const modes = ['Wireframe', 'Flat', 'Gouraud', 'Phong', 'Blinn-Phong', 'Blinn-Phong + SSS', 'Fresnel X-Ray'] as const;
export type Mode = typeof modes[number];

export interface TissueMaps { normalMap?: Texture; aoMap?: Texture; thicknessMap?: Texture }

const shadowChunk = `
// Clipped shadow map sampling (3x3 PCF) matched with packDepthToRGBA in createClippedDepthMaterial.
// Uses the exact same uClipPlane so clipped-away geometry stops casting shadows while remaining tissue casts shadows.
uniform float uShadowEnabled, uShadowSource, uShadowBias, uShadowNormalBias;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform vec2 uShadowTexel;

float sampleKeyShadow(vec3 P, vec3 N, vec3 L) {
  if (uShadowEnabled < 0.5) return 1.0;
  float ndotl = clamp(dot(N, L), 0.0, 1.0);
  // Slope-scaled depth bias prevents grazing-angle self-shadowing acne while keeping chamber shadows crisp.
  float slopeBias = uShadowBias * (0.65 + 1.85 * (1.0 - ndotl));
  vec4 sc = uShadowMatrix * vec4(P + N * (uShadowNormalBias * (0.7 + 0.8 * (1.0 - ndotl))), 1.0);
  float validW = step(0.0001, sc.w);
  vec3 proj = sc.xyz / max(sc.w, 0.0001);
  float inBounds = validW
    * step(0.0, proj.x) * step(proj.x, 1.0)
    * step(0.0, proj.y) * step(proj.y, 1.0)
    * step(0.0, proj.z) * step(proj.z, 1.0);
  vec2 uv = clamp(proj.xy, vec2(0.0), vec2(1.0));
  vec2 t = uShadowTexel;
  float currentDepth = proj.z - slopeBias;
  float lit = 0.0;
  lit += step(currentDepth, unpackRGBAToDepth(texture2D(uShadowMap, uv + vec2(-t.x, -t.y))));
  lit += step(currentDepth, unpackRGBAToDepth(texture2D(uShadowMap, uv + vec2( 0.0, -t.y))));
  lit += step(currentDepth, unpackRGBAToDepth(texture2D(uShadowMap, uv + vec2( t.x, -t.y))));
  lit += step(currentDepth, unpackRGBAToDepth(texture2D(uShadowMap, uv + vec2(-t.x,  0.0))));
  lit += step(currentDepth, unpackRGBAToDepth(texture2D(uShadowMap, uv)));
  lit += step(currentDepth, unpackRGBAToDepth(texture2D(uShadowMap, uv + vec2( t.x,  0.0))));
  lit += step(currentDepth, unpackRGBAToDepth(texture2D(uShadowMap, uv + vec2(-t.x,  t.y))));
  lit += step(currentDepth, unpackRGBAToDepth(texture2D(uShadowMap, uv + vec2( 0.0,  t.y))));
  lit += step(currentDepth, unpackRGBAToDepth(texture2D(uShadowMap, uv + vec2( t.x,  t.y))));
  return mix(1.0, lit / 9.0, inBounds);
}
`;

const lighting = `
// Ref: [PHO75], [BLI77], [COO82], [BAR11], Three.js r181 Spot Light cone — literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md §§2,3,4,5,6,7.
uniform vec3 uColor, uDirection, uPoint, uSpotPos, uSpotDir, uLights, uOptical;
uniform vec4 uLightGain, uTerms;
uniform vec2 uCone;
uniform float uSpotRange;
uniform float uMultiSpotMode;
uniform int uMultiSpotCount;
uniform int uMultiSpotShadowIdx;
uniform int uDebugPass;
uniform vec3 uMultiSpotPos[4];
uniform vec3 uMultiSpotDir[4];
uniform vec2 uMultiSpotCone[4];
uniform vec3 uMultiSpotMeta[4];
uniform vec3 uMultiSpotColor[4];
float ao = 1.0;
float transmission = 1.0;
vec3 contribution(vec3 N, vec3 V, vec3 L) {
  float diffuse = max(dot(N, L), 0.0);
  // Smooth grazing fade avoids hard specular step pops right on the N.L == 0 terminator.
  float termFade = smoothstep(0.0, 0.14, diffuse);
#ifdef BLINN
  vec3 H = normalize(L + V);
  float alignment = dot(N, H);
  // Ref: [COO82] Schlick Fresnel dielectric modulation (F0 = 0.03, illustrative tissue look-dev per NOTES §4, §7).
  float fresnel = 0.78 + 0.45 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
#else
  float alignment = dot(reflect(-L, N), V);
  float fresnel = 1.0;
#endif
  float highlight = termFade * pow(max(alignment, 0.0), uOptical.x) * fresnel;
  vec3 color = uColor * diffuse * uTerms.y + vec3(uOptical.y * highlight * uTerms.z);
#ifdef SSS
  // Ref: NOTES §7 illustrative dual-lobe wet highlight over [BLI77] base + [BAR11] SSS.
  color += vec3(0.14 * pow(max(alignment, 0.0), 64.0) * termFade * uTerms.z);
  vec3 distorted = L + 0.25 * N;
  // Ref: [BAR11] Real-time subsurface scattering approximation.
  color += vec3(1.0, 0.17, 0.08) * uOptical.z * transmission * pow(max(dot(V, -distorted), 0.0), 3.0) * uTerms.w;
#endif
  return color;
}
vec3 ambientFill(vec3 N) {
  float hemi = clamp(0.5 + 0.5 * N.y, 0.0, 1.0);
  vec3 fill = mix(vec3(.09, .12, .15), vec3(.24, .21, .18), hemi);
  return fill * uColor * ao * mix(.72, 1.0, hemi) * uLightGain.w * uTerms.x;
}
vec3 evalMultiSpotLight(int idx, vec3 P, vec3 N, vec3 V) {
  vec3 toS = uMultiSpotPos[idx] - P;
  float d = length(toS);
  vec3 L = toS / max(d, 1e-5);
  // Ref: Three.js r181 Spot Light cone, NOTES_Lighting_Shading_Models.md §6.
  float cone = smoothstep(uMultiSpotCone[idx].x, uMultiSpotCone[idx].y, dot(-L, uMultiSpotDir[idx]));
  float atten = 1.0 / (1.0 + pow(d / 0.85, 1.5));
  return uMultiSpotColor[idx] * uMultiSpotMeta[idx].y * cone * atten * contribution(N, V, L);
}
vec3 illuminate(vec3 P, vec3 N, float keyVisibility, float spotVisibility) {
  vec3 V = normalize(cameraPosition - P);
  vec3 result = ambientFill(N);
  if (uMultiSpotMode > 0.5) {
    for (int i = 0; i < 4; i++) {
      if (i < uMultiSpotCount && uMultiSpotMeta[i].x > 0.5) {
        // Shadow strictly modulates ONLY the single user-designated shadow spotlight.
        float vis = (i == uMultiSpotShadowIdx) ? spotVisibility : 1.0;
        result += vis * evalMultiSpotLight(i, P, N, V);
      }
    }
  } else {
    vec3 toSpot = uSpotPos - P;
    float spotDist = length(toSpot);
    vec3 spot = toSpot / max(spotDist, 1e-5);
    float cone = smoothstep(uCone.x, uCone.y, dot(-spot, uSpotDir));
    // Illustrative endoscopic headlamp distance falloff when uSpotRange > 0 (NOTES_Medical_Visualization §2 [PRE13]/[PRE16]).
    float spotAtten = uSpotRange > 0.0001 ? 1.0 / (1.0 + pow(spotDist / uSpotRange, 1.8)) : 1.0;
    result += uLights.x * uLightGain.x * keyVisibility * contribution(N, V, uDirection)
      + uLights.y * uLightGain.y * cone * spotAtten * spotVisibility * contribution(N, V, spot)
      + uLights.z * uLightGain.z * contribution(N, V, normalize(uPoint - P));
  }
  return result;
}
`;

const varyings = `
varying vec3 vWorld, vNormal, vLocal;
#ifdef TISSUE_MAPS
varying vec2 vMapUv[3];
#endif
#ifdef GOURAUD
varying vec3 vColor, vBackColor, vShadowColor, vBackShadowColor;
#endif
`;

export interface MaterialOptions {
  optical?: readonly [number, number, number];
  proceduralBump?: boolean;
  dynMask?: number;
}

export function materialFor(
  mode: Mode,
  shared: ReturnType<typeof createUniforms>,
  color: number,
  maps?: TissueMaps,
  options?: MaterialOptions,
) {
  const xray = mode === 'Fresnel X-Ray';
  const defines: Record<string, number> = {};
  if (mode.startsWith('Blinn')) defines.BLINN = 1;
  if (mode === 'Blinn-Phong + SSS') defines.SSS = 1;
  if (mode === 'Gouraud') defines.GOURAUD = 1;
  if (mode === 'Flat') defines.FACETED = 1;
  if (maps) defines.TISSUE_MAPS = 1;
  if (maps?.normalMap) defines.NORMAL_TEX = 1;
  if (maps?.aoMap) defines.AO_TEX = 1;
  if (maps?.thicknessMap) defines.THICK_TEX = 1;
  if (options?.proceduralBump !== false) defines.PROC_BUMP = 1;
  return new ShaderMaterial({
    name: mode,
    uniforms: {
      ...shared,
      ...(options?.optical ? { uOptical: { value: new Vector3(...options.optical) } } : {}),
      uClipMask: { value: true },
      uDynMask: { value: options?.dynMask ?? 0.0 },
      uNormalTex: { value: maps?.normalMap },
      uAoTex: { value: maps?.aoMap },
      uThickTex: { value: maps?.thicknessMap },
      uOpacity: { value: 1 },
      uColor: { value: new Color(color) },
    },
    defines,
    side: DoubleSide,
    wireframe: mode === 'Wireframe',
    transparent: xray,
    depthWrite: !xray,
    vertexShader: `// Ref: [GOU71] literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md §1.
      ${varyings}
      ${cardiacDeformVertexChunk}
      #ifdef TISSUE_MAPS
      attribute vec2 normalUv, aoUv, thickUv;
      #endif
      #ifdef GOURAUD
      ${lighting}
      #endif
      void main() {
        vLocal = position;
        #ifdef TISSUE_MAPS
        vMapUv[0] = normalUv; vMapUv[1] = aoUv; vMapUv[2] = thickUv;
        #endif
        vec4 localPosition = vec4(position, 1.0);
        #ifdef USE_INSTANCING
        localPosition = instanceMatrix * localPosition;
        #endif
        vec3 baseWorld = (modelMatrix * localPosition).xyz;
        vWorld = baseWorld + sampleCardiacDisp(baseWorld);
        vec3 baseNormal = normalize(transpose(mat3(viewMatrix)) * normalMatrix * normal);
        vNormal = deformCardiacNormal(baseWorld, baseNormal);
        #ifdef GOURAUD
        if (uMultiSpotMode > 0.5) {
          vColor = illuminate(vWorld, vNormal, 1.0, 0.0);
          vBackColor = illuminate(vWorld, -vNormal, 1.0, 0.0);
          vShadowColor = illuminate(vWorld, vNormal, 1.0, 1.0) - vColor;
          vBackShadowColor = illuminate(vWorld, -vNormal, 1.0, 1.0) - vBackColor;
        } else {
          vColor = illuminate(vWorld, vNormal, 1.0, 1.0);
          vBackColor = illuminate(vWorld, -vNormal, 1.0, 1.0);
          vShadowColor = vec3(0.0);
          vBackShadowColor = vec3(0.0);
        }
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: `// Ref: [PHO75]/[BLI77]/[BAR11], literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md; [PRE16]/[VIO04], literature/02_medical_visualization/NOTES_Medical_Visualization_Rendering.md.
      #include <packing>
      ${varyings}
      ${shadowChunk}
      ${lighting}
      uniform sampler2D uNormalTex, uAoTex, uThickTex;
      uniform float uOpacity;
      ${clipping}
      ${xray ? xrayAlpha : ''}
      void main() {
        #ifdef FACETED
        vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        #else
        vec3 N = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        #endif
        // Ref: literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md §7.
        #ifdef AO_TEX
        ao = texture2D(uAoTex, vMapUv[1]).r;
        #endif
        #ifdef SSS
        #ifdef NORMAL_TEX
        vec3 qx = dFdx(vWorld), qy = dFdy(vWorld);
        vec2 stx = dFdx(vMapUv[0]), sty = dFdy(vMapUv[0]);
        vec3 a = cross(qy, N), b = cross(N, qx);
        vec3 T = a * stx.x + b * sty.x, B = a * stx.y + b * sty.y;
        float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-16));
        N = normalize(mat3(T * k, B * k, N) * (texture2D(uNormalTex, vMapUv[0]).xyz * 2.0 - 1.0));
        #elif defined(PROC_BUMP)
        // [LI24] motivates morphology; the relief is illustrative (disabled on high-res SIO meshes to preserve real anatomy normals).
        vec3 g = cos(32.0 * vLocal + vLocal.yzx * 13.0);
        N = normalize(N + .023 * (g - N * dot(g, N)));
        #endif
        transmission = .3 + .7 * (1.0 - abs(dot(N, normalize(cameraPosition - vWorld))));
        #ifdef THICK_TEX
        transmission = 1.0 - texture2D(uThickTex, vMapUv[2]).g;
        #endif
        #endif
        clipSurface(vWorld);
        float keyVis = (uMultiSpotMode < 0.5 && uShadowSource < 0.5) ? sampleKeyShadow(vWorld, N, uDirection) : 1.0;
        float spotVis = 1.0;
        if (uMultiSpotMode > 0.5) {
          if (uMultiSpotShadowIdx >= 0 && uShadowEnabled > 0.5) {
            vec3 shL = normalize(uSpotPos - vWorld);
            spotVis = sampleKeyShadow(vWorld, N, shL);
          }
        } else if (uShadowSource >= 0.5) {
          vec3 spotL = normalize(uSpotPos - vWorld);
          spotVis = sampleKeyShadow(vWorld, N, spotL);
        }
        #ifdef GOURAUD
        vec3 color = uMultiSpotMode > 0.5
          ? ((gl_FrontFacing ? vColor : vBackColor) + (gl_FrontFacing ? vShadowColor : vBackShadowColor) * spotVis)
          : ((gl_FrontFacing ? vColor : vBackColor) * mix(0.32, 1.0, min(keyVis, spotVis)));
        #else
        vec3 color = illuminate(vWorld, N, keyVis, spotVis);
        #endif
        if (!gl_FrontFacing) color *= 0.85;
        // Diagnostic Render Passes inspired by Blender VIEW3D_PT_shading_render_pass & Face Orientation
        if (uDebugPass == 1) {
          color = N * 0.5 + 0.5;
        } else if (uDebugPass == 2) {
          // Ref: [WIL78] Williams (1978) — Pure shadow map visibility factor
          color = vec3(min(keyVis, spotVis));
        } else if (uDebugPass == 3) {
          float zLin = clamp(1.0 - distance(cameraPosition, vWorld) / 0.55, 0.0, 1.0);
          color = vec3(zLin);
        } else if (uDebugPass == 4) {
          color = gl_FrontFacing ? vec3(0.18, 0.48, 0.92) : vec3(0.92, 0.22, 0.22);
        }
        gl_FragColor = vec4(color, uOpacity * ${xray ? 'silhouetteAlpha(N, normalize(cameraPosition - vWorld))' : '1.0'});
        if (uDebugPass == 0) {
          #include <tonemapping_fragment>
        }
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Custom shadow-pass depth material sharing the EXACT same uClipEnabled/uClipPlane uniforms.
 * Ref: [VIO04]/[PRE13] — ensures clipped-away geometry stops casting shadows into open heart chambers.
 */
export function createClippedDepthMaterial(
  shared: ReturnType<typeof createUniforms>,
  clipMask = true,
  dynMask = 0.0,
): ShaderMaterial {
  return new ShaderMaterial({
    name: `ClippedDepthRGBA_c${clipMask ? 1 : 0}_d${dynMask}`,
    uniforms: {
      uClipEnabled: shared.uClipEnabled,
      uClipPlane: shared.uClipPlane,
      uClipMask: { value: clipMask },
      uDynTex: shared.uDynTex,
      uDynBoundsMin: shared.uDynBoundsMin,
      uDynBoundsMax: shared.uDynBoundsMax,
      uDynMaxAbs: shared.uDynMaxAbs,
      uDynAmount: shared.uDynAmount,
      uDynMask: { value: dynMask },
    },
    side: DoubleSide,
    vertexShader: `
      varying vec3 vWorld;
      ${cardiacDeformVertexChunk}
      void main() {
        vec4 localPosition = vec4(position, 1.0);
        #ifdef USE_INSTANCING
        localPosition = instanceMatrix * localPosition;
        #endif
        vec3 baseWorld = (modelMatrix * localPosition).xyz;
        vWorld = baseWorld + sampleCardiacDisp(baseWorld);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: `
      #include <packing>
      varying vec3 vWorld;
      ${clipping}
      void main() {
        clipSurface(vWorld);
        gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
      }`,
  });
}

/**
 * Neutral Lab shadow-catcher floor receiving the clipped shadow map so light angle & clipping
 * effects on cast shadows are immediately visible alongside chamber self-shadowing.
 */
export function createShadowCatcherMaterial(shared: ReturnType<typeof createUniforms>): ShaderMaterial {
  return new ShaderMaterial({
    name: 'LabShadowCatcher',
    uniforms: {
      uShadowEnabled: shared.uShadowEnabled,
      uShadowMap: shared.uShadowMap,
      uShadowMatrix: shared.uShadowMatrix,
      uShadowBias: shared.uShadowBias,
      uShadowNormalBias: shared.uShadowNormalBias,
      uShadowTexel: shared.uShadowTexel,
      uDirection: shared.uDirection,
      uLights: shared.uLights,
      uMultiSpotMode: shared.uMultiSpotMode,
      uMultiSpotShadowIdx: shared.uMultiSpotShadowIdx,
      uSpotPos: shared.uSpotPos,
      uSpotDir: shared.uSpotDir,
      uCone: shared.uCone,
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: `
      #include <packing>
      varying vec3 vWorld;
      varying vec2 vUv;
      uniform vec3 uDirection, uLights, uSpotPos, uSpotDir;
      uniform vec2 uCone;
      uniform float uMultiSpotMode;
      uniform int uMultiSpotShadowIdx;
      ${shadowChunk}
      void main() {
        float dist = length(vUv - vec2(0.5)) * 2.0;
        float radial = 1.0 - smoothstep(0.68, 1.0, dist);
        if (radial <= 0.001) discard;
        vec3 N = vec3(0.0, 1.0, 0.0);
        float vis = 1.0;
        if (uMultiSpotMode > 0.5) {
          if (uMultiSpotShadowIdx >= 0 && uShadowEnabled > 0.5) {
            vec3 shL = normalize(uSpotPos - vWorld);
            float cone = smoothstep(uCone.x, uCone.y, dot(-shL, uSpotDir));
            vis = mix(1.0, sampleKeyShadow(vWorld, N, shL), cone);
          }
        } else if (uLights.x > 0.5) {
          vis = sampleKeyShadow(vWorld, N, uDirection);
        }
        // Subtle calibrated grid + clear shadow darkening where occluded by remaining geometry
        vec2 g = abs(fract(vWorld.xz * 50.0 - 0.5) - 0.5) / max(fwidth(vWorld.xz * 50.0), vec2(1e-4));
        float gridLine = (1.0 - min(min(g.x, g.y), 1.0)) * 0.08;
        vec3 base = vec3(0.11, 0.16, 0.21) + vec3(gridLine);
        vec3 shaded = base * mix(0.22, 1.0, vis);
        float alpha = radial * mix(0.82, 0.42, vis);
        gl_FragColor = vec4(shaded, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
