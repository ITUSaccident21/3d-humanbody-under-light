# Archive — Nhánh Legacy Cơ thể người Toàn thân 5 lớp & Ung thư Tuyến giáp

Thư mục này lưu trữ nguyên vẹn mã nguồn và tài sản Z-Anatomy (`CC BY-SA 4.0`) của nhánh ứng dụng cũ (MVP M1–M5 & Sprint S1–S4, commit gốc `37de570` trên nhánh `main`) sau khi tách bạch để dự án tập trung hoàn toàn vào **SIO Cardiac Lighting & Rendering Lab** (ADR-09 / ADR-10).

## Thành phần đã lưu trữ
- `app/src/scene/layers/` (`L1BodyShell.ts`, `L2Skeleton.ts`, `L3Organs.ts`, `L4VascularNerves.ts`, `L5ThyroidTumor.ts`, `shapes.ts`)
- `app/src/scene/assetAdapter.ts`, `app/src/scene/glbAnatomyProvider.ts`
- `app/src/config/anatomyMetadata.ts`, `app/src/config/tnmPresets.ts`
- `app/src/ui/controlPanel.ts`
- `app/public/assets/processed/` (toàn bộ các file `.glb` Z-Anatomy toàn thân + `manifest.json`)
- `assets/scripts/export_zanatomy_glb.py`

> Lưu ý: Thư mục này chỉ dùng để lưu trữ lịch sử, không tham gia vào quá trình biên dịch Vite/TypeScript của ứng dụng Tim SIO hiện hành.
