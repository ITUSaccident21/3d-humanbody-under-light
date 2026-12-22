# Provenance & Attribution — SIO Visible Human Male Heart Cluster (`heart_sio`)

- **Dataset:** *Segmented Internal Organs of the Visible Human Male (SIO)* — VOXEL-MAN Group, University Medical Center Hamburg-Eppendorf (Karl Heinz Höhne, Bernhard Pflesser, Andreas Pommert, Martin Riemer et al.), based on the U.S. National Library of Medicine *Visible Human Male*.
- **DOI / Source:** `https://doi.org/10.5281/zenodo.15882019`
- **License:** Creative Commons Attribution 4.0 International (**CC BY 4.0**).
- **Verified Input Checksums:**
  - `SIO Object Labels.xlsx`: MD5 `3f996d6e1113a24e58304381b8e689e2`
  - `VOXEL-MAN_segmented-internal-organs.zip`: `395086431` bytes, MD5 `dbdfada24e69591bdf9650453918d9ef` (`774` CT + `774` labels + `774` RGB slices, `1256..2029`).
- **Coordinate Frame:** `SIO-VHM-MASTER-YUP-METRIC-V1` (Right-Handed Y-Up metres, `1 mm = 0.001 m`, `det(R) = +1`, `+X = Patient Left`, `+Y = Superior`, `+Z = Anterior`, `origin_ijk = [286.0, 164.5, 386.5]`).
- **Heart Cluster ROI:** `i in [219,401]`, `j in [83,265]`, `k in [64,264]` (slices `1320..1520`, dims `183x183x201`). Vessels extending beyond the ROI are intentionally truncated and capped at the ROI boundary planes recorded in `heart_sio_manifest.json`.
- **Outputs & SHA-256:**
  - `heart_sio.glb` (`5409968` bytes, DRACO level 6, 14-bit position): `8ad3f4ba1cdabd8915cd50e6b3a0efcee430bb5a17352db797b52c221d3b9230`
  - `heart_sio_display.glb` (`1425812` bytes, QEM + surface-refined display LOD, 374,834 tris, CC BY 4.0 derivative of `heart_sio.glb`): `1c1c1202776014fd25342d0230e7862588b52244db7f8b550af86c23cee9091e`
  - `heart_sio_ct_1mm.u8.gz` (`4181876` bytes): `386484fcc1d36fbc91a9fbaefc80e1395ab51586249dc025e1a9ace40aff0b4d`
  - `heart_sio_rgb_1mm.rgb.gz` (`16384661` bytes): `a833a1afd3a589c24281fe91bfdd3b33f2c8fb367330e1421cd4ebbfd5b30deb`
- **Reference Dynamic Motion Note (Excluded from Public GitHub Redistribution):**
  - Illustrative 3D dynamic contraction uses a local `24^3` displacement field (`heart_sio_conrad_motion_v1.{i16,json}`, gitignored) derived from the **CONRAD Cardiac Model v1.1** (*Unberath et al., IEEE ISBI 2015, pp. 739–742*; *Maier et al., Medical Physics 40(11):111914, 2013*, hosted at `https://www5.cs.fau.de/conrad/data/heart-model/`). Because `CardiacModel_v1.1.zip` does not include a standalone data `LICENSE` file, derived CONRAD motion files are intentionally excluded from public repository redistribution and used only for local academic demonstration.
- **Reproduce Command:** `python assets/scripts/sio_build_heart_glb.py` (Python 3.14 + `E:\Blender\blender.exe` 5.3.0, deterministic seed `20261212`).
- **Scope Disclaimer:** Source-label fidelity confirms geometric faithfulness to the SIO VOXEL-MAN labelmap (`1 mm` isotropic resolution). Cardiac valves, coronary arteries, and papillary muscles are not separately labeled in SIO and are not inferred. Independent clinical/anatomical validation is not claimed.
