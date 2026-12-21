/*
 * Diễn giải dữ liệu thời tiết (hàm thuần), dùng chung cho bản tin Discord và thẻ thời tiết trên web.
 */

/** Mã thời tiết WMO → biểu tượng + mô tả tiếng Việt. `isDay = false`: trời quang / ít mây hiện trăng. */
export function describeWeather(code: number | null, isDay = true): { icon: string; text: string } {
  if (code === null) return { icon: '🌡️', text: 'Không rõ' };
  if (code === 0) return { icon: isDay ? '☀️' : '🌙', text: 'Trời quang' };
  if (code === 1) return { icon: isDay ? '🌤️' : '🌙', text: 'Ít mây' };
  if (code === 2) return { icon: isDay ? '⛅' : '☁️', text: 'Mây rải rác' };
  if (code === 3) return { icon: '☁️', text: 'Nhiều mây' };
  if (code === 45 || code === 48) return { icon: '🌫️', text: 'Sương mù' };
  if (code >= 51 && code <= 57) return { icon: '🌦️', text: 'Mưa phùn' };
  if (code === 61) return { icon: '🌧️', text: 'Mưa nhỏ' };
  if (code === 63) return { icon: '🌧️', text: 'Mưa vừa' };
  if (code === 65) return { icon: '🌧️', text: 'Mưa to' };
  if (code === 66 || code === 67) return { icon: '🌧️', text: 'Mưa lạnh' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return { icon: '❄️', text: 'Tuyết' };
  if (code === 80) return { icon: '🌦️', text: 'Mưa rào nhẹ' };
  if (code === 81) return { icon: '🌧️', text: 'Mưa rào' };
  if (code === 82) return { icon: '⛈️', text: 'Mưa rào rất to' };
  if (code === 95) return { icon: '⛈️', text: 'Dông' };
  if (code === 96 || code === 99) return { icon: '⛈️', text: 'Dông kèm mưa đá' };
  return { icon: '🌡️', text: `Mã thời tiết ${code}` };
}

/** Mức chỉ số UV theo thang WHO: 0–2 thấp, 3–5 trung bình, 6–7 cao, 8–10 rất cao, từ 11 cực cao. */
export function uvLevel(uv: number): string {
  const v = Math.round(uv);
  if (v <= 2) return 'Thấp';
  if (v <= 5) return 'Trung bình';
  if (v <= 7) return 'Cao';
  if (v <= 10) return 'Rất cao';
  return 'Cực cao';
}
