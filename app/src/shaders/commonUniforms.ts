import { Vector2, Vector3, Vector4 } from 'three';

// Display defaults for the concentric-shell experiment.
export function createUniforms() {
  return {
    uDirection: { value: new Vector3(-2, 3, 2).normalize() },
    uSpotPos: { value: new Vector3() },
    uSpotDir: { value: new Vector3() },
    uCone: { value: new Vector2(Math.cos(0.24), Math.cos(0.12)) },
    uPoint: { value: new Vector3() },
    uLights: { value: new Vector3(1, 1, 1) },
    uClipEnabled: { value: false },
    uClipPlane: { value: new Vector4(0, 0, 1, 0) },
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
