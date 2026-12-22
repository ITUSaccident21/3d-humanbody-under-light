/**
 * Shared GLSL vertex deformation & analytical Jacobian normal transform chunk
 * synchronized across Surface Shading (lightingShaders.ts), Stencil Capping (stencilCap.ts),
 * and Clipped Shadow Depth Pass (createClippedDepthMaterial).
 *
 * Ref:
 * - Unberath M. et al. (IEEE ISBI 2015), CONRAD Cardiac Model v1.1 10-phase SSM
 *   spatially transferred to SIO geometry (literature/02_medical_visualization/NOTES_Cardiac_Motion_CONRAD_SIO.md).
 * - Khronos glTF 2.0 displacement/normal synchronization semantics for custom GLSL.
 */
export const cardiacDeformVertexChunk = `
uniform sampler2D uDynTex;
uniform vec3 uDynBoundsMin;
uniform vec3 uDynBoundsMax;
uniform float uDynMaxAbs;
uniform float uDynAmount;
uniform float uDynMask;

vec3 fetchDynCell(float ix, float iy, float iz) {
  float u = (ix + 0.5) / 24.0;
  float v = (iy + iz * 24.0 + 0.5) / 576.0;
  vec3 enc = texture2D(uDynTex, vec2(u, v)).rgb;
  return ((enc * 255.0 - 128.0) / 127.0) * uDynMaxAbs;
}

vec3 sampleCardiacDisp(vec3 worldPos) {
  float gain = uDynAmount * uDynMask;
  if (gain <= 0.0001) return vec3(0.0);
  vec3 span = max(uDynBoundsMax - uDynBoundsMin, vec3(1e-5));
  vec3 t = clamp((worldPos - uDynBoundsMin) / span, 0.0, 1.0);
  vec3 g = t * 23.0;
  vec3 i0 = min(floor(g), vec3(22.0));
  vec3 f = g - i0;
  vec3 c00 = mix(fetchDynCell(i0.x, i0.y, i0.z), fetchDynCell(i0.x + 1.0, i0.y, i0.z), f.x);
  vec3 c10 = mix(fetchDynCell(i0.x, i0.y + 1.0, i0.z), fetchDynCell(i0.x + 1.0, i0.y + 1.0, i0.z), f.x);
  vec3 c01 = mix(fetchDynCell(i0.x, i0.y, i0.z + 1.0), fetchDynCell(i0.x + 1.0, i0.y, i0.z + 1.0), f.x);
  vec3 c11 = mix(fetchDynCell(i0.x, i0.y + 1.0, i0.z + 1.0), fetchDynCell(i0.x + 1.0, i0.y + 1.0, i0.z + 1.0), f.x);
  return mix(mix(c00, c10, f.y), mix(c01, c11, f.y), f.z) * gain;
}

vec3 deformCardiacNormal(vec3 worldPos, vec3 worldN) {
  float gain = uDynAmount * uDynMask;
  if (gain <= 0.0001) return worldN;
  float eps = 0.003;
  vec3 du_dx = (sampleCardiacDisp(worldPos + vec3(eps, 0.0, 0.0)) - sampleCardiacDisp(worldPos - vec3(eps, 0.0, 0.0))) / (2.0 * eps);
  vec3 du_dy = (sampleCardiacDisp(worldPos + vec3(0.0, eps, 0.0)) - sampleCardiacDisp(worldPos - vec3(0.0, eps, 0.0))) / (2.0 * eps);
  vec3 du_dz = (sampleCardiacDisp(worldPos + vec3(0.0, 0.0, eps)) - sampleCardiacDisp(worldPos - vec3(0.0, 0.0, eps))) / (2.0 * eps);
  vec3 c0 = vec3(1.0, 0.0, 0.0) + du_dx;
  vec3 c1 = vec3(0.0, 1.0, 0.0) + du_dy;
  vec3 c2 = vec3(0.0, 0.0, 1.0) + du_dz;
  mat3 cof = mat3(cross(c1, c2), cross(c2, c0), cross(c0, c1));
  return normalize(cof * worldN);
}
`;
