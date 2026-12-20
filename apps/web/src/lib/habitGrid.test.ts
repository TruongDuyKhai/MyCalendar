import { describe, expect, it } from 'vitest';
import { completionRate, habitWeeks } from './habitGrid';

// 17/12/2026 là Thứ Năm.
const TODAY = '2026-12-17';

describe('habitWeeks', () => {
  it('12 cột tuần, bắt đầu Thứ Hai, cột cuối chứa hôm nay', () => {
    const grid = habitWeeks({ weekdays: [1, 3, 5], recent: [], startDate: '2026-01-01' }, TODAY);
    expect(grid).toHaveLength(12);
    expect(grid[0]?.[0]?.date).toBe('2026-09-28');
    expect(grid[11]?.map((c) => c.date)).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(grid[11]?.map((c) => c.scheduled)).toEqual([
      true,
      false,
      true,
      false,
      true,
      false,
      false,
    ]);
    expect(grid[11]?.[4]).toMatchObject({ outside: true, editable: false });
    expect(grid[11]?.[3]).toMatchObject({ outside: false, editable: true });
  });

  it('đánh dấu ngày đã làm, ngày trước khi bắt đầu là "outside", bù được 30 ngày', () => {
    const grid = habitWeeks(
      { weekdays: [1, 2, 3, 4, 5, 6, 7], recent: ['2026-12-16'], startDate: '2026-12-15' },
      TODAY,
    );
    const cells = grid.flat();
    expect(cells.find((c) => c.date === '2026-12-16')?.done).toBe(true);
    expect(cells.find((c) => c.date === '2026-12-14')?.outside).toBe(true);
    expect(cells.find((c) => c.date === '2026-11-17')?.editable).toBe(true);
    expect(cells.find((c) => c.date === '2026-11-16')?.editable).toBe(false);
  });
});

describe('completionRate', () => {
  it('chỉ tính ngày có lịch, từ ngày bắt đầu; hôm nay chưa làm chưa tính trượt', () => {
    const h = {
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      startDate: '2026-12-14',
      recent: ['2026-12-14', '2026-12-16'],
    };
    expect(completionRate(h, TODAY)).toEqual({ done: 2, scheduled: 3 });
    expect(completionRate({ ...h, recent: [...h.recent, TODAY] }, TODAY)).toEqual({
      done: 3,
      scheduled: 4,
    });
  });
});
