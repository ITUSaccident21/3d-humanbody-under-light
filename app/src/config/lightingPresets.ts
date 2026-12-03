export const LIGHTING_MODEL_REFERENCES = {
  gouraud: '[GOU71]',
  phong: '[PHO75]',
  blinnPhong: '[BLI77]',
  subsurfaceScattering: '[BAR11]',
  fresnel: '[COO82]',
  medicalDepthPerception: '[PRE16]',
} as const;

// Design defaults for the M1 test scene, not scientific measurements.
// Ref: [PET13] WebGL + Three.js browser-based biological visualization.
export const TEST_SCENE_APPEARANCE = {
  background: 0x07131c,
  object: 0x4fc3b3,
  keyLight: 0xffffff,
  ambientIntensity: 0.55,
  keyLightIntensity: 2.2,
} as const;
