// Ref: [COO82]/[PRE16], literature/02_medical_visualization/NOTES_Medical_Visualization_Rendering.md §2.
// PRE16 silhouette alpha, bounded for alpha blending.
export const xrayAlpha = `
float silhouetteAlpha(vec3 N, vec3 V) {
  return clamp(0.07 + pow(1.0 - abs(dot(N, V)), 3.0), 0.0, 1.0);
}
`;
