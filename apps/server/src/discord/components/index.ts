import type { ButtonHandler } from '../types';
import { habitButtons } from './habit-buttons';
import { noteButtons } from './note-buttons';
import { quickButtons } from './quick-buttons';
import { reminderButtons } from './reminder-buttons';
import { taskButtons } from './task-buttons';

/** Bộ xử lý nút bấm, tra theo phần đầu của customId ("rem:…"). */
export const buttonHandlers = new Map<string, ButtonHandler>(
  [reminderButtons, noteButtons, taskButtons, quickButtons, habitButtons].map((h) => [h.prefix, h]),
);
