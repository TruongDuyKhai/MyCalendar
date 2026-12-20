import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { DashboardPage } from './pages/DashboardPage';
import { DataPage } from './pages/DataPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { TasksPage } from './pages/TasksPage';

// FullCalendar khá nặng → tách thành chunk riêng, chỉ tải khi mở trang Lịch.
const CalendarPage = lazy(() =>
  import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })),
);
// Trình hiển thị markdown cũng khá nặng → chunk riêng.
const NotesPage = lazy(() => import('./pages/NotesPage').then((m) => ({ default: m.NotesPage })));
// Trang Thói quen (bảng lịch sử, hộp thoại) → chunk riêng, giữ bundle chính dưới 500 kB.
const HabitsPage = lazy(() =>
  import('./pages/HabitsPage').then((m) => ({ default: m.HabitsPage })),
);
// Cài đặt dùng trình hiển thị markdown (xem trước bản tin) → chunk riêng.
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route
          path="calendar"
          element={
            <Suspense fallback={<p className="text-sm text-slate-400">Đang tải lịch…</p>}>
              <CalendarPage />
            </Suspense>
          }
        />
        <Route
          path="notes"
          element={
            <Suspense fallback={<p className="text-sm text-slate-400">Đang tải ghi chú…</p>}>
              <NotesPage />
            </Suspense>
          }
        />
        <Route path="tasks" element={<TasksPage />} />
        <Route
          path="habits"
          element={
            <Suspense fallback={<p className="text-sm text-slate-400">Đang tải thói quen…</p>}>
              <HabitsPage />
            </Suspense>
          }
        />
        <Route path="data" element={<DataPage />} />
        <Route
          path="settings"
          element={
            <Suspense fallback={<p className="text-sm text-slate-400">Đang tải cài đặt…</p>}>
              <SettingsPage />
            </Suspense>
          }
        />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
