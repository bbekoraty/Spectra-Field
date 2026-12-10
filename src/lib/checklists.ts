import type { Lang } from './i18n'

/** Built-in checklists for drone inspection work (pre-flight and post-flight). Kept with the words shown when ticked. */
const ITEMS: Record<'preflight' | 'postflight', Array<[string, string, string]>> = {
  preflight: [
    ['weather', 'ลม ฝน และทัศนวิสัยอยู่ในเกณฑ์', 'Wind, rain and visibility within limits'],
    ['airspace', 'ตรวจพื้นที่บิน เขตห้ามบิน และการอนุญาตแล้ว', 'Airspace, no-fly zones and permission checked'],
    ['site', 'แจ้งผู้ติดต่อไซต์ และเข้าพื้นที่ได้แล้ว', 'Site contact informed, access arranged'],
    ['takeoff', 'จุดขึ้น-ลงปลอดภัย แจ้งคนรอบข้างแล้ว', 'Take-off area clear, people nearby briefed'],
    ['batteries', 'แบตเตอรี่โดรนและรีโมทเต็ม', 'Aircraft and remote batteries charged'],
    ['airframe', 'ตรวจใบพัดและตัวเครื่องแล้ว', 'Propellers and airframe checked'],
    ['camera', 'เลนส์/กิมบอลสะอาด เมมโมรีพอ', 'Lens and gimbal clean, enough card space'],
    ['rtk', 'RTK FIX แล้ว', 'RTK fixed'],
    ['rth', 'ตั้งความสูง RTH เหนือสิ่งกีดขวางแล้ว', 'Return-to-home altitude above obstacles'],
    ['route', 'โหลด route ใน Pilot 2 และตรวจแล้ว', 'Route loaded in Pilot 2 and checked'],
  ],
  postflight: [
    ['media', 'ตรวจจำนวนรูป/ไฟล์ครบตามแผน', 'Photo / file count as planned'],
    ['backup', 'สำรองข้อมูลแล้ว', 'Data backed up'],
    ['conditions', 'บันทึกสภาพแวดล้อม (thermal: แดด ลม อุณหภูมิ)', 'Conditions recorded (thermal: sun, wind, temperature)'],
    ['aircraft', 'ตรวจเครื่องหลังบิน เก็บแบตเตอรี่แล้ว', 'Aircraft checked, batteries stored'],
    ['site', 'แจ้งผู้ติดต่อว่าเสร็จงาน พื้นที่เรียบร้อย', 'Site contact told the work is done, area left tidy'],
    ['upload', 'เริ่มส่งข้อมูลเข้า SPECTRA แล้ว', 'Upload to SPECTRA started'],
  ],
}
export const checklistItems = (kind: 'preflight' | 'postflight', lang: Lang) =>
  ITEMS[kind].map(([key, th, en]) => ({ key, label: lang === 'th' ? th : en, done: false }))
