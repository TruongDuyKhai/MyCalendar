import {
  TASK_DESCRIPTION_MAX,
  TASK_TITLE_MAX,
  type Recurrence,
  type TaskDto,
  type TaskInput,
  type TaskPriority,
} from '@mc/shared';
import { addDays, addMinutes, isValidWall } from './wallTime';

/** Trạng thái form việc: ngày và giờ tách riêng để khớp <input type="date|time">. */
export interface TaskDraft {
  title: string;
  description: string;
  priority: TaskPriority;
  /** '' = không có hạn */
  dueDate: string;
  /** '' = hạn trong ngày (không giờ) */
  dueTime: string;
  /** '' = không nhắc */
  remindDate: string;
  remindTime: string;
  /** Lặp lại (cần có hạn); null = không lặp */
  recurrence: Recurrence | null;
}

export function emptyTaskDraft(overrides: Partial<TaskDraft> = {}): TaskDraft {
  return {
    title: '',
    description: '',
    priority: 'normal',
    dueDate: '',
    dueTime: '',
    remindDate: '',
    remindTime: '',
    recurrence: null,
    ...overrides,
  };
}

export function draftFromTask(t: TaskDto): TaskDraft {
  return {
    title: t.title,
    description: t.description ?? '',
    priority: t.priority,
    dueDate: t.due?.slice(0, 10) ?? '',
    dueTime: t.due?.slice(11, 16) ?? '',
    remindDate: t.remindAt?.slice(0, 10) ?? '',
    remindTime: t.remindAt?.slice(11, 16) ?? '',
    recurrence: t.recurrence,
  };
}

interface DraftValues {
  title: string;
  description: string | null;
  priority: TaskPriority;
  due: string | null;
  remindAt: string | null;
  recurrence: Recurrence | null;
}

/** Kiểm tra + chuyển form thành giá trị gửi API; trả chuỗi lỗi nếu sai. */
function draftValues(d: TaskDraft): DraftValues | string {
  const title = d.title.trim();
  if (!title) return 'Nhập tên việc';
  if (title.length > TASK_TITLE_MAX) return `Tên việc tối đa ${TASK_TITLE_MAX} ký tự`;
  const description = d.description.trim();
  if (description.length > TASK_DESCRIPTION_MAX) {
    return `Ghi chú tối đa ${TASK_DESCRIPTION_MAX} ký tự`;
  }
  if (d.dueTime && !d.dueDate) return 'Chọn ngày hạn trước khi chọn giờ';
  const due = d.dueDate ? (d.dueTime ? `${d.dueDate}T${d.dueTime}` : d.dueDate) : null;
  if (due && !isValidWall(due)) return 'Hạn không hợp lệ';
  if (Boolean(d.remindDate) !== Boolean(d.remindTime)) return 'Giờ nhắc cần cả ngày và giờ';
  const remindAt = d.remindDate ? `${d.remindDate}T${d.remindTime}` : null;
  if (remindAt && !isValidWall(remindAt)) return 'Giờ nhắc không hợp lệ';
  if (d.recurrence && !due) return 'Việc lặp lại cần có hạn';
  if (d.recurrence?.until && due && d.recurrence.until < due.slice(0, 10)) {
    return 'Ngày kết thúc lặp phải từ ngày hạn trở đi';
  }
  return {
    title,
    description: description || null,
    priority: d.priority,
    due,
    remindAt,
    recurrence: d.recurrence,
  };
}

/** Dữ liệu tạo việc mới. */
export function draftToCreateInput(d: TaskDraft): TaskInput | string {
  return draftValues(d);
}

/** Chỉ các trường đã đổi so với việc đang sửa (PATCH). */
export function draftToChanges(d: TaskDraft, t: TaskDto): TaskInput | string {
  const v = draftValues(d);
  if (typeof v === 'string') return v;
  const changes: TaskInput = {};
  if (v.title !== t.title) changes.title = v.title;
  if (v.description !== t.description) changes.description = v.description;
  if (v.priority !== t.priority) changes.priority = v.priority;
  if (v.due !== t.due) changes.due = v.due;
  if (v.remindAt !== t.remindAt) changes.remindAt = v.remindAt;
  if (JSON.stringify(v.recurrence) !== JSON.stringify(t.recurrence)) {
    changes.recurrence = v.recurrence;
  }
  return changes;
}

export interface WallPreset {
  label: string;
  /** 'YYYY-MM-DD' (hạn) hoặc 'YYYY-MM-DDTHH:mm' (giờ nhắc) */
  value: string;
}

/** Chọn nhanh hạn: hôm nay, ngày mai, sau 1 tuần. */
export function duePresets(today: string): WallPreset[] {
  return [
    { label: 'Hôm nay', value: today },
    { label: 'Ngày mai', value: addDays(today, 1) },
    { label: 'Tuần sau', value: addDays(today, 7) },
  ];
}

/** Chọn nhanh giờ nhắc theo hạn hiện tại của form (không có hạn thì không gợi ý). */
export function remindPresets(d: TaskDraft): WallPreset[] {
  if (!d.dueDate || !isValidWall(d.dueDate)) return [];
  if (d.dueTime) {
    const due = `${d.dueDate}T${d.dueTime}`;
    if (!isValidWall(due)) return [];
    return [
      { label: 'Đúng hạn', value: due },
      { label: 'Trước 15 phút', value: addMinutes(due, -15) },
      { label: 'Trước 1 giờ', value: addMinutes(due, -60) },
      { label: 'Trước 1 ngày', value: addMinutes(due, -1440) },
    ];
  }
  return [
    { label: '8:00 ngày hạn', value: `${d.dueDate}T08:00` },
    { label: '20:00 hôm trước', value: `${addDays(d.dueDate, -1)}T20:00` },
  ];
}
