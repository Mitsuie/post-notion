import { app } from '../api/app.ts';

/**
 * Cloudflare Workers（Static Assets）用エントリポイント
 * - `/api/*` は wrangler.toml の `run_worker_first` により本 Worker が直接処理する
 * - 静的アセット配信および SPA フォールバックは `[assets]` 側が担当し、`dist/_headers`（CSP 含む）を適用する
 */
export default app;
