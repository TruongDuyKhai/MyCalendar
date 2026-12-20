import type { SlashCommand } from '../types';
import { amlichCommand } from './amlich';
import { digestCommand } from './digest';
import { eventCommand } from './event';
import { nhacCommand } from './nhac';
import { noteCommand } from './note';
import { pingCommand } from './ping';
import { taskCommand } from './task';
import { thoiquenCommand } from './thoiquen';
import { dontinCommand } from './dontin';
import { todayCommand } from './today';
import { weekCommand } from './week';

/** Danh sách lệnh. Thêm lệnh mới: tạo file trong thư mục này, đăng ký ở đây, rồi chạy `npm run discord:register`. */
export const commands: SlashCommand[] = [
  nhacCommand,
  todayCommand,
  weekCommand,
  eventCommand,
  noteCommand,
  taskCommand,
  thoiquenCommand,
  digestCommand,
  dontinCommand,
  amlichCommand,
  pingCommand,
];

export const commandMap = new Map(commands.map((c) => [c.data.name, c]));
