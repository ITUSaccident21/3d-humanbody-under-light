import { DataTexture, Matrix4, RGBAFormat, UnsignedByteType, Vector2, Vector3, Vector4 } from 'three';

// 1x1 white depth fallback (1.0 = unoccluded) used before first shadow render pass.
function createFallbackDepthTexture(): DataTexture {
  const tex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat, UnsignedByteType);
  tex.needsUpdate = true;
  return tex;
}

// Display defaults for lighting, clipping, term isolation, and clipped shadow mapping.
// Ref: [PHO75]/[BLI77]/[BAR11], literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md;
//      [VIO04]/[PRE13], literature/02_medical_visualization/NOTES_Medical_Visualization_Rendering.md §5.
export function createUniforms() {
  return {
    uDirection: { value: new Vector3(-2, 3, 2).normalize() },
    uSpotPos: { value: new Vector3() },
    uSpotDir: { value: new Vector3() },
    uCone: { value: new Vector2(Math.cos(0.24), Math.cos(0.12)) },
    uPoint: { value: new Vector3(1.3, 0.1, 0) },
    uLights: { value: new Vector3(1, 1, 1) },
    // Intensities: x=key, y=spot, z=point, w=ambient/hemisphere multiplier
    uLightGain: { value: new Vector4(1.0, 0.55, 0.72, 1.0) },
    // Term isolation switches: x=ambient, y=diffuse, z=specular, w=sss
    uTerms: { value: new Vector4(1, 1, 1, 1) },
    // Optical parameters: x=shininess, y=specularStrength, z=sssStrength
    uOptical: { value: new Vector3(36.0, 0.32, 0.85) },
    uClipEnabled: { value: false },
    uClipPlane: { value: new Vector4(0, 0, 1, 0) },
    // Clipped Shadow Mapping uniforms (synchronized with Key DirectionalLight or Endoscopic SpotLight)
    uShadowEnabled: { value: 0.0 },
    uShadowSource: { value: 0.0 }, // 0.0 = Key Directional, 1.0 = Endoscopic SpotLight
    uSpotRange: { value: 0.0 },    // 0.0 = unattenuated (Lab/Legacy), >0 = endoscopic headlamp falloff (m)
    uShadowMap: { value: createFallbackDepthTexture() as unknown },
    uShadowMatrix: { value: new Matrix4() },
    uShadowBias: { value: 0.0012 },
    uShadowNormalBias: { value: 0.0006 },
    uShadowTexel: { value: new Vector2(1 / 2048, 1 / 2048) },
    // Synchronized CONRAD v1.1 -> SIO 3D cardiac contraction lattice uniforms (uDynAmount=0 => exact static ref)
    uDynTex: { value: createFallbackDepthTexture() },
    uDynBoundsMin: { value: new Vector3(-0.07, 0.11, -0.09) },
    uDynBoundsMax: { value: new Vector3(0.12, 0.33, 0.09) },
    uDynMaxAbs: { value: 0.006 },
    uDynAmount: { value: 0.0 },
    // Multi-spotlight Lab uniforms (max 4 interactive spotlights; single user-designated shadow caster).
    // Ref: [PHO75]/[BLI77]/[BAR11] & Three.js r181 Spot Light cone, literature/01_lighting_rendering/NOTES_Lighting_Shading_Models.md §§2,3,5,6.
    uMultiSpotMode: { value: 0.0 },      // 0.0 = Legacy/Endoscopy single-path, 1.0 = SIO Multi-Spotlight Lab
    uMultiSpotCount: { value: 0 },       // Active array length (0..4)
    uMultiSpotShadowIdx: { value: -1 },  // 0..3 when designated shadow spotlight is ON, -1 when OFF/deleted/unassigned
    uMultiSpotPos: {
      value: [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
    },
    uMultiSpotDir: {
      value: [
        new Vector3(0, -1, 0),
        new Vector3(0, -1, 0),
        new Vector3(0, -1, 0),
        new Vector3(0, -1, 0),
      ],
    },
    // x = cos(outerHalfRad), y = cos(innerHalfRad)
    uMultiSpotCone: {
      value: [
        new Vector2(Math.cos(0.4), Math.cos(0.26)),
        new Vector2(Math.cos(0.4), Math.cos(0.26)),
        new Vector2(Math.cos(0.4), Math.cos(0.26)),
        new Vector2(Math.cos(0.4), Math.cos(0.26)),
      ],
    },
    // x = enabled (0/1), y = intensity, z = reserved
    uMultiSpotMeta: {
      value: [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
    },
    // Per-spotlight RGB color tint (1,1,1 = neutral surgical white)
    uMultiSpotColor: {
      value: [new Vector3(1, 1, 1), new Vector3(1, 1, 1), new Vector3(1, 1, 1), new Vector3(1, 1, 1)],
    },
    // Diagnostic Render Pass: 0=Combined, 1=World Normals, 2=Shadow Only [WIL78], 3=Depth Z, 4=Face Orientation
    uDebugPass: { value: 0 },
  };
}

// Ref: [VIO04]/[PRE13], literature/02_medical_visualization/NOTES_Medical_Visualization_Rendering.md §5.
export const clipping = `
uniform bool uClipEnabled, uClipMask;
uniform vec4 uClipPlane;
void clipSurface(vec3 positionWorld) {
  if (uClipEnabled && uClipMask && dot(uClipPlane.xyz, positionWorld) + uClipPlane.w > 0.0) discard;
}
`;
