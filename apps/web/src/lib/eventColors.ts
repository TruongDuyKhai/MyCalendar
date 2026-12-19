import type { EventColor } from '@mc/shared';

export interface ColorStyle {
  label: string;
  bg: string;
  text: string;
}

/** Bảng màu sự kiện (đủ tương phản với chữ trên nền tối). */
export const EVENT_COLOR_STYLES: Record<EventColor, ColorStyle> = {
  amber: { label: 'Vàng', bg: '#f59e0b', text: '#0b1020' },
  sky: { label: 'Xanh dương', bg: '#0284c7', text: '#ffffff' },
  emerald: { label: 'Xanh lá', bg: '#059669', text: '#ffffff' },
  rose: { label: 'Hồng', bg: '#e11d48', text: '#ffffff' },
  violet: { label: 'Tím', bg: '#7c3aed', text: '#ffffff' },
  slate: { label: 'Xám', bg: '#475569', text: '#ffffff' },
};

/** Màu khi sự kiện không chọn màu. */
export const DEFAULT_EVENT_COLOR: EventColor = 'amber';

export const eventColorStyle = (color: EventColor | null): ColorStyle =>
  EVENT_COLOR_STYLES[color ?? DEFAULT_EVENT_COLOR];
