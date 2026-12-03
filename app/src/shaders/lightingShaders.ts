import { Color, DoubleSide, ShaderMaterial, type Texture } from 'three';
import { clipping, type createUniforms } from './commonUniforms';
import { xrayAlpha } from './xrayFresnelShader';

export const modes = ['Wireframe', 'Flat', 'Gouraud', 'Phong', 'Blinn-Phong', 'Blinn-Phong + SSS', 'Fresnel X-Ray'] as const;
export type Mode = typeof modes[number];

export interface TissueMaps { normalMap?: Texture; aoMap?: Texture; thicknessMap?: Texture }
const lighting = `
// Ref: [PHO75], [BLI77], [BAR11], literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md §§2,3,5,6.
uniform vec3 uColor, uDirection, uPoint, uSpotPos, uSpotDir, uLights;
uniform vec2 uCone;
float ao = 1.0;
float transmission = 1.0;
vec3 contribution(vec3 N, vec3 V, vec3 L) {
  float diffuse = max(dot(N, L), 0.0);
#ifdef BLINN
  float alignment = dot(N, normalize(L + V));
#else
  float alignment = dot(reflect(-L, N), V);
#endif
  float highlight = diffuse > 0.0 ? pow(max(alignment, 0.0), 36.0) : 0.0;
  vec3 color = uColor * diffuse + vec3(0.32 * highlight);
#ifdef SSS
  // S2 §7: second, narrow wet lobe over the broad [BLI77] highlight.
  color += vec3(0.24 * pow(max(alignment,0.0),128.0) * step(0.0001,diffuse));
  vec3 distorted = L + 0.25 * N;
  // Scale and constant shell thickness combined for this homogeneous test shell.
  color += vec3(1.0, 0.17, 0.08) * 0.85 * transmission * pow(max(dot(V, -distorted), 0.0), 3.0);
#endif
  return color;
}
vec3 illuminate(vec3 P, vec3 N) {
  vec3 V = normalize(cameraPosition - P);
  vec3 spot = normalize(uSpotPos - P);
  float cone = smoothstep(uCone.x, uCone.y, dot(-spot, uSpotDir));
  float hemi = clamp(0.5 + 0.5*N.y,0.0,1.0);
  vec3 fill = mix(vec3(.09,.12,.15),vec3(.24,.21,.18),hemi);
  return fill * uColor * ao * mix(.72,1.0,hemi) + uLights.x * contribution(N, V, uDirection)
    + 0.55 * uLights.y * cone * contribution(N, V, spot)
    + 0.72 * uLights.z * contribution(N, V, normalize(uPoint - P));
}
`;

const varyings = `
varying vec3 vWorld, vNormal, vLocal;
#ifdef TISSUE_MAPS
varying vec2 vMapUv[3];
#endif
#ifdef GOURAUD
varying vec3 vColor, vBackColor;
#endif
`;
export function materialFor(mode: Mode, shared: ReturnType<typeof createUniforms>, color: number, maps?: TissueMaps) {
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
  return new ShaderMaterial({
    name: mode, uniforms: { ...shared, uClipMask: {value:true}, uNormalTex:{value:maps?.normalMap}, uAoTex:{value:maps?.aoMap}, uThickTex:{value:maps?.thicknessMap}, uOpacity: { value: 1 }, uColor: { value: new Color(color) } }, defines,
    side: DoubleSide, wireframe: mode === 'Wireframe', transparent: xray, depthWrite: !xray,
    vertexShader: `// Ref: [GOU71] literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md §1.
      ${varyings}
      #ifdef TISSUE_MAPS
      attribute vec2 normalUv, aoUv, thickUv;
      #endif
      #ifdef GOURAUD
      ${lighting}
      #endif
      void main() {
        vLocal=position;
        #ifdef TISSUE_MAPS
        vMapUv[0]=normalUv; vMapUv[1]=aoUv; vMapUv[2]=thickUv;
        #endif
        vec4 localPosition = vec4(position, 1.0);
        #ifdef USE_INSTANCING
        localPosition = instanceMatrix * localPosition;
        #endif
        vWorld = (modelMatrix * localPosition).xyz;
        vNormal = normalize(transpose(mat3(viewMatrix)) * normalMatrix * normal);
        #ifdef GOURAUD
        vColor = illuminate(vWorld, vNormal);
        vBackColor = illuminate(vWorld, -vNormal);
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: `// Ref: [PHO75]/[BLI77]/[BAR11], literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md; [PRE16]/[VIO04], literature/02_medical_visualization/NOTES_Medical_Visualization_Rendering.md.
      ${varyings}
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
        ao = texture2D(uAoTex,vMapUv[1]).r;
        #endif
        #ifdef SSS
        #ifdef NORMAL_TEX
        vec3 qx=dFdx(vWorld), qy=dFdy(vWorld);
        vec2 stx=dFdx(vMapUv[0]), sty=dFdy(vMapUv[0]);
        vec3 a=cross(qy,N), b=cross(N,qx);
        vec3 T=a*stx.x+b*sty.x, B=a*stx.y+b*sty.y;
        float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-16));
        N=normalize(mat3(T*k,B*k,N)*(texture2D(uNormalTex,vMapUv[0]).xyz*2.0-1.0));
        #else
        // [LI24] motivates morphology; the relief is illustrative.
        vec3 g=cos(32.0*vLocal+vLocal.yzx*13.0);
        N=normalize(N+.023*(g-N*dot(g,N)));
        #endif
        transmission=.3+.7*(1.0-abs(dot(N,normalize(cameraPosition-vWorld))));
        #ifdef THICK_TEX
        transmission=1.0-texture2D(uThickTex,vMapUv[2]).g;
        #endif
        #endif
        clipSurface(vWorld);
        #ifdef GOURAUD
        vec3 color = gl_FrontFacing ? vColor : vBackColor;
        #else
        vec3 color = illuminate(vWorld, N);
        #endif
        if (!gl_FrontFacing) color *= 0.75;
        gl_FragColor = vec4(color, uOpacity * ${xray ? 'silhouetteAlpha(N, normalize(cameraPosition - vWorld))' : '1.0'});
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
