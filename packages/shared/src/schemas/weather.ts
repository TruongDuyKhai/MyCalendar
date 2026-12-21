/*
 * GET /api/weather: thời tiết hiện tại + 24 giờ tới + 7 ngày tới (Open-Meteo) cho địa điểm trong
 * cài đặt `weather`. Giờ là "giờ wall" theo APP_TIMEZONE ('YYYY-MM-DDTHH:mm' / 'YYYY-MM-DD'), giống
 * API sự kiện. Số đo có thể null khi nguồn dữ liệu thiếu.
 */

export interface WeatherNowDto {
  /** Thời điểm của số đo (mỗi 15 phút), 'YYYY-MM-DDTHH:mm' */
  time: string;
  /** °C */
  temperature: number | null;
  /** Nhiệt độ cảm nhận, °C */
  apparentTemperature: number | null;
  /** Độ ẩm, % */
  humidity: number | null;
  /** Mã thời tiết WMO */
  weatherCode: number | null;
  isDay: boolean;
  /** Gió ở độ cao 10 m, km/h */
  windSpeed: number | null;
  /** Lượng mưa 15 phút qua, mm */
  precipitation: number | null;
}

export interface WeatherHourDto {
  /** 'YYYY-MM-DDTHH:00' */
  time: string;
  temperature: number | null;
  weatherCode: number | null;
  /** Khả năng mưa, % */
  precipitationChance: number | null;
  isDay: boolean;
}

export interface WeatherDayDto {
  /** 'YYYY-MM-DD' */
  date: string;
  weatherCode: number | null;
  tempMax: number | null;
  tempMin: number | null;
  /** Khả năng mưa cao nhất trong ngày, % */
  precipitationChance: number | null;
  /** 'YYYY-MM-DDTHH:mm' */
  sunrise: string | null;
  sunset: string | null;
  uvIndexMax: number | null;
}

export interface WeatherReportDto {
  location: { name: string; latitude: number; longitude: number };
  current: WeatherNowDto;
  /** Tối đa 24 giờ, bắt đầu từ giờ hiện tại */
  hourly: WeatherHourDto[];
  /** Tối đa 7 ngày, bắt đầu từ hôm nay */
  daily: WeatherDayDto[];
  /** Lúc server lấy dữ liệu từ Open-Meteo (ISO 8601 UTC) */
  fetchedAt: string;
  /** true: lần lấy mới nhất bị lỗi, đây là dữ liệu cũ còn giữ lại */
  stale: boolean;
}

export interface WeatherResponse {
  /** Cài đặt "Hiện trên Tổng quan" (`weather.dashboard`). false thì `report` = null. */
  enabled: boolean;
  report: WeatherReportDto | null;
}
