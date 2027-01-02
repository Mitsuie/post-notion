import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { secureHeaders } from 'hono/secure-headers';
import type { Bindings } from './types.ts';
import { cfAccessMiddleware } from './middleware/cfAccess.ts';
import { tagsRouter } from './routes/tags.ts';
import { postsRouter } from './routes/posts.ts';
import { statusRouter } from './routes/status.ts';
import { configRouter } from './routes/config.ts';
import { dashboardRouter } from './routes/dashboard.ts';
import { dailyReportRouter } from './routes/dailyReport.ts';

export const app = new Hono<{ Bindings: Bindings }>();

// セキュリティ関連ヘッダー（public/_headers と同じ方針。Pages Functions の応答には _headers が適用されないため付与する）
// contentSecurityPolicy は HTML 静的配信（server/index.ts）と共有するためここには含めず、下の /api/* 専用ミドルウェアで付与する
export const SECURE_HEADERS_OPTIONS: NonNullable<Parameters<typeof secureHeaders>[0]> = {
  xFrameOptions: 'DENY',
  xContentTypeOptions: 'nosniff',
  referrerPolicy: 'strict-origin-when-cross-origin',
  permissionsPolicy: { camera: [], microphone: [], geolocation: [] },
};

app.use('*', secureHeaders(SECURE_HEADERS_OPTIONS));

// /api/* 応答専用の厳格な CSP（JSON API のためスクリプトやフレーム埋め込みを全面禁止する）
app.use('/api/*', async (c, next) => {
  await next();
  c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
});

// Cloudflare Access JWT 検証（CF_ACCESS_* が設定されている環境のみ有効）
app.use('/api/*', cfAccessMiddleware());

// CSRF 対策: フォーム由来の Content-Type での書き込みは同一オリジンのみ許可
app.use('/api/*', csrf());

// 書き込み系メソッドは JSON のみ受け付ける（HTML フォームから送れない形式に限定する）
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
app.use('/api/*', async (c, next) => {
  if (WRITE_METHODS.has(c.req.method)) {
    const contentType = c.req.header('content-type') || '';
    if (!/^application\/json\b/i.test(contentType)) {
      return c.json(
        { error: 'Unsupported Media Type', message: 'Content-Type には application/json を指定してください' },
        415
      );
    }
  }
  await next();
});

// Health Check
app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'post-notion-bff',
  });
});

// Mount Routes
app.route('/api/tags', tagsRouter);
app.route('/api/posts', postsRouter);
app.route('/api/status', statusRouter);
app.route('/api/config', configRouter);
app.route('/api/dashboard', dashboardRouter);
app.route('/api/daily-report', dailyReportRouter);

// 未定義の /api/* ルートは JSON の 404 を返す
// （Node.js サーバーで SPA フォールバックへ落ちて 200 text/html が返り、フロントがセッション失効と誤検知するのを防ぐ）
app.all('/api/*', (c) => {
  return c.json(
    { error: 'Not Found', message: '指定された API エンドポイントは存在しません' },
    404
  );
});

export default app;
