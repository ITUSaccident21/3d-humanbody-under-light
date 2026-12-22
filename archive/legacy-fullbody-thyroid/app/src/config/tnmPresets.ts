export type TCategory = 'T1a' | 'T1b' | 'T2' | 'T3a' | 'T3b' | 'T4a' | 'T4b';
export type NCategory = 'N0' | 'N1a' | 'N1b';
export type MCategory = 'M0' | 'M1';

export interface TnmPreset {
  readonly code: TCategory | NCategory | MCategory;
  readonly descriptionVi: string;
}

// Ref: [AMI17] AJCC 8th Edition; values transcribed from
// literature/03_anatomy_oncology/SPEC_Thyroid_Cancer_FMA_TNM_Complications.md.
export const T_PRESETS: readonly TnmPreset[] = [
  { code: 'T1a', descriptionVi: '≤ 1 cm, khu trú trong tuyến giáp' },
  { code: 'T1b', descriptionVi: '> 1 cm và ≤ 2 cm, khu trú trong tuyến giáp' },
  { code: 'T2', descriptionVi: '> 2 cm và ≤ 4 cm, khu trú trong tuyến giáp' },
  { code: 'T3a', descriptionVi: '> 4 cm, khu trú trong tuyến giáp' },
  { code: 'T3b', descriptionVi: 'Xâm lấn đại thể cơ dưới móng' },
  { code: 'T4a', descriptionVi: 'Xâm lấn khí quản, thanh quản, thực quản hoặc dây RLN' },
  { code: 'T4b', descriptionVi: 'Xâm lấn cân trước cột sống hoặc bao bọc động mạch cảnh/mạch trung thất' },
];

export const N_PRESETS: readonly TnmPreset[] = [
  { code: 'N0', descriptionVi: 'Chưa di căn hạch vùng' },
  { code: 'N1a', descriptionVi: 'Di căn hạch khoang trung tâm nhóm VI–VII' },
  { code: 'N1b', descriptionVi: 'Di căn hạch cổ bên nhóm II–V hoặc hạch sau hầu' },
];

export const M_PRESETS: readonly TnmPreset[] = [
  { code: 'M0', descriptionVi: 'Chưa di căn xa' },
  { code: 'M1', descriptionVi: 'Di căn xa tới phổi và/hoặc xương trục' },
];

export interface Tnm { t: TCategory; n: NCategory; m: MCategory }
export const complicationLabels = {
  trachealCompression: 'Chèn ép khí quản', rlnInvasion: 'Xâm lấn RLN phải',
  lymphNodeMetastasis: 'Di căn hạch cổ', carotidEsophagealInvasion: 'Xâm lấn thực quản / cảnh',
  distantMetastasis: 'Di căn xa',
};
export type Effects = Record<keyof typeof complicationLabels, boolean>;

// Ref: [AMI17], SPEC §2–3. Representative display diameters (metres).
// T3b/T4 are defined by extension, not by a further size threshold.
export const exampleDiameter: Record<TCategory,number> = {
  T1a:.008, T1b:.015, T2:.03, T3a:.044, T3b:.044, T4a:.044, T4b:.044,
};
export function effectsFor({t,n,m}: Tnm): Effects {
  const invasive = t === 'T4a' || t === 'T4b';
  return { trachealCompression: invasive, rlnInvasion: invasive, carotidEsophagealInvasion: invasive,
    lymphNodeMetastasis: n !== 'N0', distantMetastasis: m === 'M1' };
}
