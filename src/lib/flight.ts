/*
 * Starting values for setting up a mission in DJI Pilot 2 / FlightHub 2, by kind of job. They are a place to start
 * and should be adjusted to the site. Where a value comes from a standard or a real flight, `source` says so.
 */
import type { IllusKind } from '../screens/Illus'

type Txt = [th: string, en: string]
export interface Param { key: string; illus: IllusKind; label: Txt; value: Txt; why: Txt; source?: Txt }
export interface Mission { key: string; icon: 'roof' | 'pile' | 'thermal' | 'facade'; name: Txt; route: Txt; params: Param[] }

export const MISSIONS: Mission[] = [
  {
    key: 'roof', icon: 'roof', name: ['หลังคา / แผนที่ 2D', 'Roof / 2D map'], route: ['Mapping (Area route)', 'Mapping (Area route)'],
    params: [
      { key: 'alt', illus: 'altitude', label: ['ความสูงบิน', 'Altitude'], value: ['40–60 m', '40–60 m'],
        why: ['ยิ่งต่ำ ยิ่งเห็นรายละเอียด (GSD เล็ก) แต่ใช้เวลาบินนานขึ้น — ใช้ตัวคำนวณ GSD ด้านล่าง', 'Lower = finer detail (smaller GSD) but longer flights — use the GSD calculator below'] },
      { key: 'overlap', illus: 'overlap', label: ['ซ้อนทับ หน้า / ข้าง', 'Overlap front / side'], value: ['80% / 70%', '80% / 70%'],
        why: ['รูปต้องซ้อนกันมากพอให้ต่อเป็นแผนที่ได้ หลังคาเรียบ สีเดียว ต้องซ้อนมาก', 'Photos must overlap enough to stitch; plain uniform roofs need more'] },
      { key: 'gimbal', illus: 'nadir', label: ['มุมกล้อง', 'Gimbal'], value: ['−90° (มองตรงลง)', '−90° (straight down)'],
        why: ['ภาพตรงลงใช้ทำ orthomosaic และ DSM', 'Straight-down photos make the orthomosaic and DSM'] },
      { key: 'elev', illus: 'oblique', label: ['Elevation optimization', 'Elevation optimization'], value: ['เปิด', 'On'],
        why: ['เพิ่มภาพเฉียงท้ายภารกิจ ช่วยให้ความสูง (DSM) แม่นขึ้น', 'Adds oblique photos at the end; heights (DSM) come out more accurate'] },
      { key: 'course', illus: 'course', label: ['ทิศเส้นบิน (Course angle)', 'Course angle'], value: ['ขนานด้านยาวของพื้นที่', 'Along the long side'],
        why: ['เลี้ยวกลับน้อยครั้ง บินเร็วขึ้น แบตพอกว่า', 'Fewer turns: shorter flight, battery lasts'] },
      { key: 'speed', illus: 'speed', label: ['ความเร็ว', 'Speed'], value: ['ให้แอปคำนวณ (≤ 10 m/s)', 'Let the app set it (≤ 10 m/s)'],
        why: ['แอปตั้งความเร็วตามช่วงถ่ายรูปและ overlap ถ้าแสงน้อยให้ลดลงกันภาพเบลอ', 'The app matches speed to the shutter interval and overlap; slow down in low light to avoid blur'] },
      { key: 'rtk', illus: 'rtk', label: ['ตำแหน่ง', 'Positioning'], value: ['RTK FIX ก่อนขึ้นบิน', 'RTK FIX before take-off'],
        why: ['ตำแหน่งแม่นระดับเซนติเมตร เทียบรอบตรวจกันได้', 'Centimetre positions; surveys line up with each other'] },
    ],
  },
  {
    key: 'pile', icon: 'pile', name: ['ปริมาตรกองวัสดุ', 'Stockpile volume'], route: ['Mapping + Elevation optimization', 'Mapping + Elevation optimization'],
    params: [
      { key: 'alt', illus: 'altitude', label: ['ความสูงบิน', 'Altitude'], value: ['60–80 m (GSD 2–3 cm)', '60–80 m (GSD 2–3 cm)'],
        why: ['ปริมาตรต้องการความสูงที่แม่น มากกว่ารายละเอียดเล็กๆ', 'Volume needs accurate heights more than fine detail'] },
      { key: 'overlap', illus: 'overlap', label: ['ซ้อนทับ หน้า / ข้าง', 'Overlap front / side'], value: ['80% / 75%', '80% / 75%'],
        why: ['กองวัสดุผิวคล้ายกันทั้งกอง ซ้อนมากช่วยให้หาจุดต่อภาพได้', 'Piles look alike all over; more overlap helps matching'] },
      { key: 'elev', illus: 'oblique', label: ['ภาพเฉียง', 'Oblique photos'], value: ['เปิด Elevation optimization (กองสูงชัน: Smart Oblique)', 'Elevation optimization on (steep piles: Smart Oblique)'],
        why: ['เห็นด้านข้างกอง ปริมาตรไม่หาย', 'Sees the sides of piles; no lost volume'] },
      { key: 'repeat', illus: 'repeat', label: ['ทุกรอบเหมือนกัน', 'Same every time'], value: ['route เดิม ความสูงเดิม เวลาใกล้เดิม', 'Same route, altitude, similar time'],
        why: ['ตัวเลขแต่ละรอบเทียบกันได้ใน timeline', 'Each survey compares on the timeline'] },
      { key: 'rtk', illus: 'rtk', label: ['ตำแหน่ง', 'Positioning'], value: ['RTK FIX + จุดตรวจสอบ 1 จุดในไซต์', 'RTK FIX + one check point on site'],
        why: ['จุดที่รู้ความสูงแน่นอน ใช้ยืนยันว่าความสูงไม่เพี้ยน', 'A point of known height confirms heights are right'] },
      { key: 'site', illus: 'course', label: ['หน้างาน', 'On site'], value: ['บินตอนเครื่องจักรไม่ตักกอง', 'Fly when machines are not moving the piles'],
        why: ['กองที่ถูกตักระหว่างบินจะคำนวณผิด', 'A pile moved during the flight comes out wrong'] },
    ],
  },
  {
    key: 'thermal', icon: 'thermal', name: ['Thermal หลังคา / Solar PV', 'Thermal roof / solar PV'], route: ['Mapping หรือ Waypoint', 'Mapping or Waypoint'],
    params: [
      { key: 'sun', illus: 'sun', label: ['แสงแดด (PV)', 'Sunlight (PV)'], value: ['≥ 600 W/m² คงที่ · 10:00–14:00', '≥ 600 W/m², steady · 10:00–14:00'],
        why: ['แผงต้องจ่ายไฟพอ จุดร้อนผิดปกติถึงจะเห็นชัด', 'Panels must carry enough current for faults to show'], source: ['IEC TS 62446-3 — ตรวจกับฉบับที่ใช้', 'IEC TS 62446-3 — check your copy'] },
      { key: 'leak', illus: 'evening', label: ['หลังคารั่ว / ความชื้น', 'Roof leaks / moisture'], value: ['หลังพระอาทิตย์ตก หลังวันแดดจัด', 'After sunset following a sunny day'],
        why: ['จุดที่ชื้นเก็บความร้อนนานกว่า เห็นเป็นจุดอุ่นตอนหลังคาเย็นลง', 'Wet areas hold heat longer and show warm as the roof cools'] },
      { key: 'wind', illus: 'wind', label: ['ลม / เมฆ', 'Wind / cloud'], value: ['ลม ≤ 28 km/h · เมฆ ≤ 2/8', 'Wind ≤ 28 km/h · cloud ≤ 2/8'],
        why: ['ลมแรงพาความร้อนออก เมฆทำให้แสงไม่คงที่', 'Wind carries heat away; clouds make sunlight unsteady'], source: ['IEC TS 62446-3 — ตรวจกับฉบับที่ใช้', 'IEC TS 62446-3 — check your copy'] },
      { key: 'res', illus: 'altitude', label: ['ความละเอียด', 'Resolution'], value: ['1 เซลล์ ≥ 5×5 พิกเซล thermal', '≥ 5×5 thermal pixels per cell'],
        why: ['ถ้าพิกเซลน้อยกว่านี้ อุณหภูมิจุดเล็กจะถูกเฉลี่ยหาย — ลดความสูงจนได้', 'Fewer pixels average small hot spots away — fly lower until met'], source: ['IEC TS 62446-3 — ตรวจกับฉบับที่ใช้', 'IEC TS 62446-3 — check your copy'] },
      { key: 'gimbal', illus: 'gimbal', label: ['มุมกล้อง', 'Gimbal'], value: ['เอียงเลี่ยงแสงสะท้อนดวงอาทิตย์', 'Tilt to avoid sun reflections'],
        why: ['แสงสะท้อนบนกระจกแผงดูเหมือนจุดร้อน', 'Reflections on panel glass look like hot spots'] },
      { key: 'speed', illus: 'speed', label: ['ความเร็ว', 'Speed'], value: ['≤ 5 m/s', '≤ 5 m/s'],
        why: ['กล้อง thermal ต้องการเวลาเปิดรับแสงนานกว่า บินเร็วภาพเบลอ', 'Thermal cameras need longer exposure; fast flight blurs'] },
      { key: 'emis', illus: 'nadir', label: ['Emissivity', 'Emissivity'], value: ['ตั้งตามวัสดุ (กระจกแผง ~0.85)', 'Per material (panel glass ~0.85)'],
        why: ['ค่านี้ผิด อุณหภูมิที่อ่านได้จะผิดทั้งภาพ', 'A wrong value shifts every temperature read'] },
    ],
  },
  {
    key: 'facade', icon: 'facade', name: ['ผนังอาคาร (Facade)', 'Building facade'], route: ['Waypoint ขนานผนัง', 'Waypoints parallel to the wall'],
    params: [
      { key: 'dist', illus: 'wall', label: ['ระยะห่างผนัง', 'Distance to wall'], value: ['8–15 m (GSD ≤ 1 cm)', '8–15 m (GSD ≤ 1 cm)'],
        why: ['ใกล้พอเห็นรอยร้าว ไกลพอปลอดภัยจากลมหมุนข้างอาคาร', 'Close enough for cracks, far enough from gusts by the building'] },
      { key: 'gimbal', illus: 'gimbal', label: ['มุมกล้อง', 'Gimbal'], value: ['0° (มองตรงเข้าผนัง)', '0° (facing the wall)'],
        why: ['ภาพตั้งฉากกับผนัง วัดขนาดรอยได้ถูก', 'Square-on photos measure defects correctly'] },
      { key: 'overlap', illus: 'overlap', label: ['ซ้อนทับ แนวนอน / แนวตั้ง', 'Overlap horizontal / vertical'], value: ['80% / 70%', '80% / 70%'],
        why: ['ใช้ต่อภาพผนังทั้งด้าน', 'Stitches the whole wall'] },
      { key: 'course', illus: 'course', label: ['เส้นทาง', 'Route'], value: ['เป็นแถวขึ้น-ลง หรือซ้าย-ขวา ทีละชั้น', 'Rows up-down or left-right, floor by floor'],
        why: ['ครอบคลุมทุกส่วนของผนัง ไม่ตกหล่น', 'Covers every part of the wall'] },
      { key: 'speed', illus: 'speed', label: ['ความเร็ว', 'Speed'], value: ['≤ 3 m/s · เปิดหลบสิ่งกีดขวาง', '≤ 3 m/s · obstacle sensing on'],
        why: ['ใกล้อาคาร มีสายไฟ กันสาด ต้องช้าและปลอดภัย', 'Near buildings: cables, awnings — go slow and safe'] },
    ],
  },
]

/**
 * GSD (cm/pixel) per metre of altitude or distance, and the photo's size in pixels, with where the numbers come from.
 * The Matrice 4T wide camera is listed at 12 MP (4032 × 3024), the size its mapping photos were measured at.
 */
export interface Camera { key: string; name: string; ratio: number; px: [number, number]; source: Txt }
export const CAMERAS: Camera[] = [
  { key: 'm4td', name: 'Matrice 4TD / 4T (wide)', ratio: 1.9 / 55.94, px: [4032, 3024],
    source: ['จากรายงานโมเดลจริง (FlightHub 2, 9 ธ.ค. 2026): 55.9 m → 1.9 cm', 'From a real model report (FlightHub 2, 9 Dec 2026): 55.9 m → 1.9 cm'] },
  { key: 'm3e', name: 'Mavic 3E', ratio: 1 / 36.5, px: [5280, 3956], source: ['DJI: GSD = H/36.5', 'DJI: GSD = H/36.5'] },
  { key: 'p1', name: 'Zenmuse P1 (35 mm)', ratio: 1 / 80, px: [8192, 5460], source: ['DJI: GSD = H/80', 'DJI: GSD = H/80'] },
  // 640 × 512 over a 45° diagonal field of view: 0.101 cm per pixel for each metre
  { key: 'm4t-ir', name: 'Matrice 4T (thermal)', ratio: (200 * Math.tan((22.5 * Math.PI) / 180)) / Math.hypot(640, 512), px: [640, 512],
    source: ['สเปก DJI: 640 × 512, มุมมองทแยง 45°', 'DJI specs: 640 × 512, 45° diagonal field of view'] },
]
