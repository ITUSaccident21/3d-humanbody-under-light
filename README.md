# 3D Human Body Under Light — Interactive WebGL Anatomy & Lighting/Rendering Visualization

> **Đề tài Đồ họa máy tính:** *Xây dựng ứng dụng Web 3D (tĩnh và động) mô phỏng giải phẫu cơ thể người toàn thân 5 lớp và trực quan hóa Ung thư tuyến giáp dựa trên Mô hình Chiếu sáng và Kết xuất (Lighting Model – Rendering Model).*

## 1. Tính năng chính

- **7 Chế độ Chiếu sáng & Tô bóng (Custom GLSL Shaders):**
  - `Wireframe`, `Flat`, `Gouraud`, `Phong`, `Blinn-Phong`, `Blinn-Phong + Real-time SSS` (Hemisphere Fill + Wet Specular + ACES Filmic Tone Mapping), và `Fresnel X-Ray`.
  - 3 nguồn sáng độc lập: Đèn phẫu thuật (Directional), Đèn nội soi gắn Camera (Spot), và Đèn điểm quay quỹ đạo (Point).
- **Mặt cắt Giải phẫu Đặc thời gian thực (3-Pass Stencil Buffer Capping):**
  - Cắt lớp 3 trục `X / Y / Z`, đóng nắp đặc kín các cơ quan đặc, giữ lòng ống rỗng cho khí quản/mạch máu và tùy chọn giữ nguyên khối u `L5` nhô nổi trên mặt cắt.
- **Giải phẫu Toàn thân 5 Lớp chuẩn FMA & Ung thư Tuyến giáp (AJCC 8th TNM):**
  - `L1` Hệ cơ & Vỏ cơ thể (X-Ray), `L2` Bộ xương toàn thân, `L3` Cơ quan nội tạng, `L4` Hệ tim mạch – Mạch máu & Thần kinh RLN, `L5` Khối u tuyến giáp & 5 biến chứng giải phẫu (`T1a–T4b`, `N0–N1b`, `M0–M1`).
  - Hỗ trợ chế độ **3D Tĩnh / 3D Động** (nhịp thở phổi, nhịp tim đập, dòng tế bào di căn `M1`), Raycasting tra cứu mã FMA, Smooth Camera Fly-To (4 góc nhìn), HUD đo `FPS / Triangles / Draw calls` và xuất ảnh `PNG`.

## 2. Yêu cầu hệ thống (Requirements)

- **Node.js:** `>= 18.x` (khuyên dùng Node 20 LTS)
- **Trình quản lý gói:** `npm` (đi kèm Node.js)
- **Trình duyệt:** Chrome / Edge / Firefox hỗ trợ WebGL 2.0
- **Thư viện chính** (khai báo trong `app/package.json`): `three`, `vite`, `typescript`
- *(Tùy chọn, nếu xuất lại lưới từ Blender)*: **Blender 3.6+ / 4.x** cho script `assets/scripts/export_zanatomy_glb.py`

## 3. Cài đặt & Chạy ứng dụng

```bash
cd app
npm install
npm run dev
```

Build bản production:

```bash
cd app
npm run build
npm run preview
```

## 4. Nguồn dữ liệu 3D & Giấy phép (Attribution)

- 3D anatomical base meshes in `app/public/assets/processed/` are adapted from **Z-Anatomy / BodyParts3D** (DBCLS, Japan), licensed under **Creative Commons Attribution-ShareAlike (CC BY-SA 4.0)**.

## 5. Tuyên bố phạm vi y tế (Medical Disclaimer)

> Ứng dụng là nguyên mẫu trực quan hóa **Đồ họa máy tính** và **giải phẫu 3D** phục vụ mục đích nghiên cứu học thuật & giáo dục; **không** thay thế cho chẩn đoán hoặc tư vấn y khoa lâm sàng.
