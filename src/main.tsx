import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryCache, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { SessionExpiredError, NetworkError } from './utils/apiClient';
import { dispatchToast } from './utils/toastEvents';
import { createPersistOptions, refetchRestoredQueries } from './utils/queryPersist';
import './index.css';

declare global {
  interface Window {
    __APP_MOUNTED__?: () => void;
  }
}

/**
 * QueryCache のエラーハンドラ
 * - セッション失効時はモーダル側で通知するためトーストを出さない
 * - 通信エラーは従来どおりトースト通知する
 * - 既にキャッシュデータを表示中の再取得失敗時も既存一覧を維持したままトーストで知らせる
 */
export function handleQueryCacheError(error: unknown, query: { state: { data: unknown } }): void {
  if (error instanceof SessionExpiredError) return;
  if (error instanceof NetworkError) {
    dispatchToast('error', error.message);
    return;
  }
  if (query.state.data !== undefined) {
    dispatchToast(
      'error',
      error instanceof Error && error.message ? error.message : 'データの再取得に失敗しました'
    );
  }
}

const queryClient = new QueryClient({
  // 一覧取得などのクエリが通信エラーまたはキャッシュ表示中の再取得で失敗した場合に通知する
  // （ミューテーションは各 onError が表示するため重複させない）
  queryCache: new QueryCache({
    onError: handleQueryCacheError,
  }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // セッション失効時は無駄な再試行をせず即座にエラー扱いにする（通信エラーは1回だけ再試行）
      retry: (failureCount, error) => {
        if (error instanceof SessionExpiredError) return false;
        return failureCount < 1;
      },
    },
  },
});

const persistOptions = createPersistOptions();

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        {/* タイムラインの先頭ページとタグ一覧を端末に保存し、起動直後は前回の内容を表示しつつ裏で再取得する */}
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={persistOptions}
          onSuccess={() => refetchRestoredQueries(queryClient)}
        >
          <ToastProvider>
            <App />
          </ToastProvider>
        </PersistQueryClientProvider>
      </ErrorBoundary>
    </React.StrictMode>
  );
}

// 起動完了シグナル (index.html のタイムアウト監視を解除)
if (typeof window.__APP_MOUNTED__ === 'function') {
  window.__APP_MOUNTED__();
}

// PWA Service Worker 登録
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.log('ServiceWorker registration failed:', err);
    });
  });
}
