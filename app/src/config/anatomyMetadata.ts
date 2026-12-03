export interface AnatomyMetadata {
  readonly fmaId: `FMA:${number}`;
  readonly nameVi: string;
  readonly nameEn: string;
  readonly descriptionVi: string;
}

// Ref: [ROS03], [MIT09] and
// literature/03_anatomy_oncology/SPEC_Thyroid_Cancer_FMA_TNM_Complications.md §§1.1–1.2.
export const ANATOMY_METADATA = {
  head: { fmaId: 'FMA:7154', nameVi: 'Đầu', nameEn: 'Head', descriptionVi: 'Vùng đầu thuộc lớp vỏ cơ thể định vị toàn thân (X-Ray Fresnel).' },
  neck: { fmaId: 'FMA:7155', nameVi: 'Cổ', nameEn: 'Neck', descriptionVi: 'Vùng cổ bao quanh cụm tuyến giáp, khí quản, thanh quản và bó mạch cảnh.' },
  trunk: { fmaId: 'FMA:7181', nameVi: 'Thân mình', nameEn: 'Trunk', descriptionVi: 'Lớp vỏ thân mình bao bọc lồng ngực và ổ bụng.' },
  arm: { fmaId: 'FMA:24890', nameVi: 'Cánh tay', nameEn: 'Arm', descriptionVi: 'Chi trên — mốc đối chiếu giải phẫu toàn thân.' },
  forearm: { fmaId: 'FMA:9663', nameVi: 'Cẳng tay', nameEn: 'Forearm', descriptionVi: 'Phần cẳng tay thuộc lớp vỏ định vị toàn thân.' },
  hand: { fmaId: 'FMA:9712', nameVi: 'Bàn tay', nameEn: 'Hand', descriptionVi: 'Phần bàn tay thuộc lớp vỏ định vị toàn thân.' },
  thigh: { fmaId: 'FMA:24967', nameVi: 'Đùi', nameEn: 'Thigh', descriptionVi: 'Chi dưới — mốc đối chiếu giải phẫu toàn thân.' },
  leg: { fmaId: 'FMA:24979', nameVi: 'Cẳng chân', nameEn: 'Leg', descriptionVi: 'Phần cẳng chân thuộc lớp vỏ định vị toàn thân.' },
  foot: { fmaId: 'FMA:9664', nameVi: 'Bàn chân', nameEn: 'Foot', descriptionVi: 'Phần bàn chân thuộc lớp vỏ định vị toàn thân.' },
  skull: { fmaId: 'FMA:46565', nameVi: 'Hộp sọ', nameEn: 'Skull', descriptionVi: 'Khung xương đầu thuộc hệ xương trục.' },
  cervical: { fmaId: 'FMA:9915', nameVi: 'Đốt sống cổ', nameEn: 'Cervical vertebra', descriptionVi: 'Cột sống cổ phía sau thực quản và cụm tuyến giáp.' },
  thoracic: { fmaId: 'FMA:9139', nameVi: 'Đốt sống ngực', nameEn: 'Thoracic vertebra', descriptionVi: 'Cột sống ngực thuộc xương trục — một trong các vị trí đích của di căn xương xa (M1).' },
  lumbar: { fmaId: 'FMA:9921', nameVi: 'Đốt sống thắt lưng', nameEn: 'Lumbar vertebra', descriptionVi: 'Cột sống thắt lưng thuộc hệ xương trục.' },
  sternum: { fmaId: 'FMA:7485', nameVi: 'Xương ức', nameEn: 'Sternum', descriptionVi: 'Xương thành trước lồng ngực, mốc giới hạn dưới khoang cổ trung tâm.' },
  rib: { fmaId: 'FMA:7574', nameVi: 'Xương sườn', nameEn: 'Rib', descriptionVi: 'Khung xương sườn bảo vệ phổi — có thể xuất hiện ổ di căn xương trục (M1).' },
  hip: { fmaId: 'FMA:16585', nameVi: 'Xương hông', nameEn: 'Hip bone', descriptionVi: 'Khung chậu thuộc hệ xương toàn thân.' },
  humerus: { fmaId: 'FMA:13303', nameVi: 'Xương cánh tay', nameEn: 'Humerus', descriptionVi: 'Xương dài chi trên.' },
  radius: { fmaId: 'FMA:23463', nameVi: 'Xương quay', nameEn: 'Radius', descriptionVi: 'Xương vùng cẳng tay.' },
  ulna: { fmaId: 'FMA:23466', nameVi: 'Xương trụ', nameEn: 'Ulna', descriptionVi: 'Xương vùng cẳng tay.' },
  femur: { fmaId: 'FMA:9611', nameVi: 'Xương đùi', nameEn: 'Femur', descriptionVi: 'Xương dài chi dưới.' },
  tibia: { fmaId: 'FMA:24476', nameVi: 'Xương chày', nameEn: 'Tibia', descriptionVi: 'Xương vùng cẳng chân.' },
  fibula: { fmaId: 'FMA:24479', nameVi: 'Xương mác', nameEn: 'Fibula', descriptionVi: 'Xương vùng cẳng chân.' },
  carotid: { fmaId: 'FMA:3939', nameVi: 'Động mạch cảnh chung', nameEn: 'Common carotid artery', descriptionVi: 'Mạch lớn chạy dọc hai bên ngoài thùy giáp; có nguy cơ bị khối u bao bọc ở giai đoạn T4b.' },
  jugular: { fmaId: 'FMA:4724', nameVi: 'Tĩnh mạch cảnh trong', nameEn: 'Internal jugular vein', descriptionVi: 'Tĩnh mạch lớn vùng cổ dẫn lưu máu về tĩnh mạch chủ trên; liên quan chuỗi hạch cổ bên II–V và đường di căn máu.' },
  arch: { fmaId: 'FMA:3768', nameVi: 'Cung động mạch chủ', nameEn: 'Arch of aorta', descriptionVi: 'Động mạch lớn vùng trung thất trên.' },
  cava: { fmaId: 'FMA:4720', nameVi: 'Tĩnh mạch chủ trên', nameEn: 'Superior vena cava', descriptionVi: 'Nhận máu tĩnh mạch từ vùng đầu–cổ đổ về tim phải.' },
  pulmonaryArtery: { fmaId: 'FMA:66326', nameVi: 'Động mạch phổi', nameEn: 'Pulmonary artery', descriptionVi: 'Dẫn máu từ tim phải lên lưới mao mạch phổi — đường di chuyển của tế bào u trong di căn phổi (M1).' },
  pulmonaryVein: { fmaId: 'FMA:66643', nameVi: 'Tĩnh mạch phổi', nameEn: 'Pulmonary vein', descriptionVi: 'Dẫn máu giàu oxy từ phổi về tim trái.' },
  thyroid: { fmaId: 'FMA:9603', nameVi: 'Tuyến giáp', nameEn: 'Thyroid gland', descriptionVi: 'Tuyến nội tiết hình cánh bướm (2 thùy và eo giáp) ôm mặt trước–bên khí quản; vị trí khởi phát ung thư tuyến giáp nguyên phát.' },
  esophagus: { fmaId: 'FMA:7131', nameVi: 'Thực quản', nameEn: 'Esophagus', descriptionVi: 'Ống tiêu hóa nằm ngay phía sau khí quản; có nguy cơ bị khối u tuyến giáp xâm lấn ở giai đoạn T4a.' },
  trachea: { fmaId: 'FMA:7394', nameVi: 'Khí quản', nameEn: 'Trachea', descriptionVi: 'Đường dẫn khí có các vòng sụn nằm ngay sau eo giáp và giữa hai thùy giáp; dễ bị chèn ép, đẩy lệch hoặc xâm lấn (T4a).' },
  larynx: { fmaId: 'FMA:55097', nameVi: 'Thanh quản', nameEn: 'Larynx', descriptionVi: 'Cơ quan phát âm và đường thở nằm ngay phía trên tuyến giáp; có nguy cơ bị xâm lấn ở giai đoạn T4a.' },
  lungs: { fmaId: 'FMA:7195', nameVi: 'Phổi', nameEn: 'Lung', descriptionVi: 'Cơ quan hô hấp trong lồng ngực (có nhịp thở ở chế độ 3D Động) — vị trí di căn xa đường máu phổ biến nhất (M1).' },
  parathyroid: { fmaId: 'FMA:13890', nameVi: 'Tuyến cận giáp', nameEn: 'Parathyroid gland', descriptionVi: 'Bốn tuyến nhỏ nằm sát mặt sau hai thùy tuyến giáp, điều hòa chuyển hóa canxi.' },
  heart: { fmaId: 'FMA:7088', nameVi: 'Tim', nameEn: 'Heart', descriptionVi: 'Trung tâm hệ tuần hoàn (có nhịp đập ở chế độ 3D Động), trung chuyển dòng máu tĩnh mạch lên tuần hoàn phổi.' },
  liver: { fmaId: 'FMA:7197', nameVi: 'Gan', nameEn: 'Liver', descriptionVi: 'Tạng lớn vùng hạ sườn phải trong bối cảnh giải phẫu nội tạng toàn thân.' },
  stomach: { fmaId: 'FMA:7148', nameVi: 'Dạ dày', nameEn: 'Stomach', descriptionVi: 'Cơ quan tiêu hóa vùng thượng vị nối tiếp thực quản.' },
  recurrentLaryngealNerve: { fmaId: 'FMA:6246', nameVi: 'Dây thần kinh thanh quản quặt ngược', nameEn: 'Recurrent laryngeal nerve', descriptionVi: 'Chạy dọc rãnh khí–thực quản sát mặt sau thùy giáp; bị khối u xâm lấn (T4a) gây liệt dây thanh, khàn tiếng hoặc khó thở.' },
} as const satisfies Record<string, AnatomyMetadata>;
