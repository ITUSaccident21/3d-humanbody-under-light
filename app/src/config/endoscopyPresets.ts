/**
 * Verified single-chamber Virtual Cardiac Endoscopy Stage 1 configuration for SIO Right Atrium (label 11012).
 *
 * Geometric coordinates & clearances were computed directly from the SIO Visible Human Male labelmap
 * (Zenodo 15882019, CC BY 4.0) and verified via Blender 5.3.0 BVHTree ray-casting against the decoded
 * QA-approved `heart_sio_display.glb` (experiments/sio_heart_endoscopy_qa/chamber_corridor_qa.json).
 *
 * Technical precedents:
 * - Virtual cardiac CT endoscopy: DOI 10.1016/j.hrthm.2025.05.071
 * - Synchronized overview + endoscopic navigation: https://pmc.ncbi.nlm.nih.gov/articles/PMC1767040/
 * - Endoscopic spot lighting & depth perception: [PRE13]/[PRE16],
 *   literature/02_medical_visualization/NOTES_Medical_Visualization_Rendering.md §2.
 */

export interface EndoscopyPosePreset {
  readonly id: 'poseA' | 'poseB';
  readonly labelVi: string;
  readonly descriptionVi: string;
  readonly position: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly verifiedClearanceMm: number;
}

export interface EndoscopyTorchPreset {
  readonly id: 'coaxialNarrow' | 'grazingOffset';
  readonly labelVi: string;
  readonly yawOffsetDeg: number;
  readonly pitchOffsetDeg: number;
  readonly coneDeg: number;
  readonly intensity: number;
  readonly parallaxMm: number;
  readonly ambientGain: number;
}

export const SIO_RA_ENDOSCOPY_CONFIG = {
  chamberNameVi: 'Buồng Nhĩ phải (Right Atrium · SIO 11012)',
  sioLabelId: 11012,
  fovDeg: 68,
  nearM: 0.0012,
  farM: 0.35,
  /** Minimum allowed Euclidean distance to any visible heart mesh triangle (4.0 mm > 3.3x near plane). */
  minWallClearanceM: 0.004,
  /** Verified safe interior bounds inside Right Atrium (11012) where EDT/BVHTree clearance >= 5.5 mm. */
  safeBoundsMin: [-0.027, 0.1695, -0.0145] as readonly [number, number, number],
  safeBoundsMax: [0.014, 0.2195, 0.0345] as readonly [number, number, number],
  /** Verifiable anteromedial superior RA wall recess landmark (SIO slice 1420, voxel [285.1, 190.8, 164.0]). */
  landmark: {
    nameVi: 'Hốc thành trước-trong trên Nhĩ phải (SIO lát 1420)',
    position: [-0.000914, 0.22255, 0.02631] as readonly [number, number, number],
    sioSliceNumber: 1420,
    voxelIjk: [285.09, 190.81, 163.95] as readonly [number, number, number],
  },
  /** Foreground muscular shelf ridge that occludes the landmark from Pose A (14.34 mm in front of landmark). */
  occluderRidge: {
    nameVi: 'Gờ thành cơ trước-trong Nhĩ phải (che mốc từ góc A)',
    position: [-0.002462, 0.208897, 0.022216] as readonly [number, number, number],
    voxelIjk: [283.54, 186.72, 177.6] as readonly [number, number, number],
  },
  poses: {
    poseA: {
      id: 'poseA',
      labelVi: 'Góc A · Mốc bị gờ cơ che',
      descriptionVi: 'Đầu soi ở vùng dưới-trong Nhĩ phải (cách thành 19,8 mm); gờ cơ phía trước chắn trực tiếp đường nhìn tới mốc lát 1420.',
      position: [-0.005, 0.1865, 0.0155],
      lookAt: [-0.000914, 0.22255, 0.02631],
      verifiedClearanceMm: 19.76,
    },
    poseB: {
      id: 'poseB',
      labelVi: 'Góc B · Lộ mốc sau khi đổi góc',
      descriptionVi: 'Đầu soi tiến lên trên-ngoài 16,4 mm trong hành lang an toàn (cách thành 17,9 mm), vượt qua gờ cơ để lộ trực tiếp mốc lát 1420.',
      position: [-0.011, 0.1995, 0.0075],
      lookAt: [-0.000914, 0.22255, 0.02631],
      verifiedClearanceMm: 17.88,
    },
  } satisfies Record<'poseA' | 'poseB', EndoscopyPosePreset>,
  torchPresets: {
    coaxialNarrow: {
      id: 'coaxialNarrow',
      labelVi: 'Đèn đồng trục (44°)',
      yawOffsetDeg: 0,
      pitchOffsetDeg: 0,
      coneDeg: 44,
      intensity: 1.25,
      parallaxMm: 0.4,
      ambientGain: 0.8,
    },
    grazingOffset: {
      id: 'grazingOffset',
      labelVi: 'Đèn lệch chiếu lướt (52°)',
      yawOffsetDeg: 9,
      pitchOffsetDeg: -5,
      coneDeg: 52,
      intensity: 1.95,
      parallaxMm: 5.5,
      ambientGain: 0.55,
    },
  } satisfies Record<'coaxialNarrow' | 'grazingOffset', EndoscopyTorchPreset>,
};
