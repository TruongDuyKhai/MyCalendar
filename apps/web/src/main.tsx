import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { authKeys } from './hooks/useAuth';
import { ApiError, isUnauthorized } from './lib/api';
import './index.css';

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    // Phiên hết hạn khi đang dùng → làm mới trạng thái đăng nhập → ProtectedRoute chuyển về /login.
    onError: (error, query) => {
      if (isUnauthorized(error) && query.queryKey[0] !== authKeys.all[0]) {
        void queryClient.invalidateQueries({ queryKey: authKeys.me });
      }
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Không thử lại với lỗi 4xx (sai dữ liệu / chưa đăng nhập).
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status >= 400 && error.status < 500) &&
        failureCount < 2,
    },
  },
});

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Không tìm thấy phần tử #root');

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
