import { z } from 'zod';

/*
 * Cài đặt ứng dụng, lưu theo nhóm trong bảng `settings` (key = tên nhóm, value = JSON).
 * Thêm nhóm mới: thêm schema + giá trị mặc định ở đây, server và web tự dùng theo.
 */

export const TIME_OF_DAY_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const timeOfDay = z.string().regex(TIME_OF_DAY_REGEX, 'Giờ phải có dạng HH:mm (00:00–23:59)');

export const digestSettingsSchema = z.object({
  enabled: z.boolean(),
  /** Giờ gửi mỗi ngày, theo APP_TIMEZONE */
  time: timeOfDay,
});
export type DigestSettings = z.infer<typeof digestSettingsSchema>;

/** Tổng kết tuần: gửi một lần mỗi tuần vào thứ `day` (1 = Thứ Hai … 7 = Chủ Nhật). */
export const weeklyDigestSettingsSchema = z.object({
  enabled: z.boolean(),
  day: z.number().int().min(1, 'Thứ từ 1 (T2) đến 7 (CN)').max(7, 'Thứ từ 1 (T2) đến 7 (CN)'),
  time: timeOfDay,
  /** Thêm đoạn tóm tắt bằng AI (cần GEMINI_API_KEY). Gửi nội dung ghi chú trong tuần cho Google. */
  aiSummary: z.boolean(),
});
export type WeeklyDigestSettings = z.infer<typeof weeklyDigestSettingsSchema>;

/** Tin nhắn DM gửi cho bot. */
export const dmCaptureSettingsSchema = z.object({
  /**
   * true: câu có ngày giờ rõ ràng ("mai 9h họp nhóm") thì tạo luôn lịch / việc.
   * false: luôn lưu thành ghi chú Hộp thư, kèm nút gợi ý "⏰ Thành lịch".
   */
  autoCreate: z.boolean(),
});
export type DmCaptureSettings = z.infer<typeof dmCaptureSettingsSchema>;

/** Thời tiết (Open-Meteo, không cần API key): một địa điểm dùng cho cả bản tin lẫn web. */
export const weatherSettingsSchema = z.object({
  /** Thêm dự báo vào bản tin sáng / tổng kết tối */
  enabled: z.boolean(),
  /** Hiện thẻ thời tiết (hiện tại, 24 giờ, 7 ngày) trên trang Tổng quan của web */
  dashboard: z.boolean(),
  locationName: z
    .string()
    .trim()
    .min(1, 'Tên địa điểm không được để trống')
    .max(100, 'Tên địa điểm tối đa 100 ký tự'),
  latitude: z.number().min(-90, 'Vĩ độ từ -90 đến 90').max(90, 'Vĩ độ từ -90 đến 90'),
  longitude: z.number().min(-180, 'Kinh độ từ -180 đến 180').max(180, 'Kinh độ từ -180 đến 180'),
});
export type WeatherSettings = z.infer<typeof weatherSettingsSchema>;

export const settingsSchemas = {
  morningDigest: digestSettingsSchema,
  eveningDigest: digestSettingsSchema,
  weeklyDigest: weeklyDigestSettingsSchema,
  dmCapture: dmCaptureSettingsSchema,
  weather: weatherSettingsSchema,
};

export interface AppSettings {
  /** Bản tin sáng: lịch hôm nay, việc quá hạn / đến hạn, Hộp thư, thời tiết */
  morningDigest: DigestSettings;
  /** Tổng kết tối: việc đã xong / còn lại hôm nay, lịch và việc ngày mai */
  eveningDigest: DigestSettings;
  /** Tổng kết tuần: việc đã xong, ghi chú, thói quen, tuần tới, tóm tắt AI */
  weeklyDigest: WeeklyDigestSettings;
  /** Tin nhắn DM: tự tạo lịch / việc hay lưu ghi chú */
  dmCapture: DmCaptureSettings;
  /** Thời tiết: trong bản tin và / hoặc trên Tổng quan, cùng một địa điểm */
  weather: WeatherSettings;
}
export type SettingsKey = keyof AppSettings;
export const SETTINGS_KEYS = Object.keys(settingsSchemas) as SettingsKey[];

export const SETTINGS_DEFAULTS: AppSettings = {
  morningDigest: { enabled: true, time: '07:00' },
  eveningDigest: { enabled: true, time: '21:00' },
  // AI tắt mặc định: chỉ gửi ghi chú cho Google khi chủ sở hữu chủ động bật.
  weeklyDigest: { enabled: true, day: 7, time: '20:00', aiSummary: false },
  dmCapture: { autoCreate: true },
  weather: {
    enabled: false,
    dashboard: true,
    locationName: 'Hà Nội',
    latitude: 21.0285,
    longitude: 105.8542,
  },
};

/** PATCH /api/settings: chỉ gửi nhóm/trường cần đổi. Nhóm lạ bị từ chối. */
export const settingsPatchSchema = z.strictObject({
  morningDigest: digestSettingsSchema.partial().optional(),
  eveningDigest: digestSettingsSchema.partial().optional(),
  weeklyDigest: weeklyDigestSettingsSchema.partial().optional(),
  dmCapture: dmCaptureSettingsSchema.partial().optional(),
  weather: weatherSettingsSchema.partial().optional(),
});
export type SettingsPatch = z.input<typeof settingsPatchSchema>;

/** Địa điểm gợi ý cho thời tiết (có thể nhập toạ độ khác). */
export const WEATHER_LOCATIONS: readonly { name: string; latitude: number; longitude: number }[] = [
  { name: 'Hà Nội', latitude: 21.0285, longitude: 105.8542 },
  { name: 'TP. Hồ Chí Minh', latitude: 10.8231, longitude: 106.6297 },
  { name: 'Đà Nẵng', latitude: 16.0544, longitude: 108.2022 },
  { name: 'Hải Phòng', latitude: 20.8449, longitude: 106.6881 },
  { name: 'Cần Thơ', latitude: 10.0452, longitude: 105.7469 },
  { name: 'Huế', latitude: 16.4637, longitude: 107.5909 },
  { name: 'Nha Trang', latitude: 12.2388, longitude: 109.1967 },
  { name: 'Đà Lạt', latitude: 11.9404, longitude: 108.4583 },
  { name: 'Vũng Tàu', latitude: 10.4114, longitude: 107.1362 },
  { name: 'Quy Nhơn', latitude: 13.7829, longitude: 109.2196 },
  { name: 'Vinh', latitude: 18.6796, longitude: 105.6813 },
  { name: 'Hạ Long', latitude: 20.9712, longitude: 107.0448 },
  { name: 'Buôn Ma Thuột', latitude: 12.6667, longitude: 108.05 },
];

/** morning: bản tin sáng · evening: tổng kết tối · weekly: tổng kết tuần */
export const DIGEST_KINDS = ['morning', 'evening', 'weekly'] as const;
export type DigestKind = (typeof DIGEST_KINDS)[number];
export const DIGEST_LABELS: Record<DigestKind, string> = {
  morning: 'Bản tin sáng',
  evening: 'Tổng kết tối',
  weekly: 'Tổng kết tuần',
};

/** GET /api/digest/preview?kind=… · POST /api/digest/send { kind } */
export const digestKindSchema = z.object({ kind: z.enum(DIGEST_KINDS) });

export interface DigestPreviewResponse {
  kind: DigestKind;
  /** Nội dung đúng như tin Discord (markdown kiểu Discord) */
  text: string;
  /** Nhãn các nút kèm theo */
  buttons: string[];
}
