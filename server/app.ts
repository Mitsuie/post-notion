import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { secureHeaders } from 'hono/secure-headers';
import { app as apiApp, SECURE_HEADERS_OPTIONS } from '../api/app.ts';
import type { Bindings } from '../api/types.ts';
import { buildContentSecurityPolicy, CSP_HEADER_NAME } from '../scripts/csp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_DIST_DIR = path.resolve(__dirname, '../dist');

export type CreateServerAppOptions = {
  /** .env / .dev.vars の探索基点および相対 distDir の解決基点（既定: process.cwd()） */
  cwd?: string;
  /** 静的ファイル配信および index.html の参照先ディレクトリ（相対パス時は cwd 基点、空文字・未指定時は DEFAULT_DIST_DIR） */
  distDir?: string;
  /** ベースとなる環境変数（既定: process.env） */
  baseEnv?: Record<string, string | undefined>;
};

/**
 * Node.js スタンドアロンサーバー用の Hono アプリケーションを構築する
 */
export function createServerApp(options: CreateServerAppOptions = {}) {
  const cwd = path.resolve(options.cwd?.trim() ? options.cwd : process.cwd());
  const rawDistDir = options.distDir?.trim() ? options.distDir : DEFAULT_DIST_DIR;
  const distDir = path.resolve(cwd, rawDistDir);
  const envPath = path.resolve(cwd, '.env');
  const devVarsPath = path.resolve(cwd, '.dev.vars');

  // 環境変数の読み込みヘルパー（リクエストごとに .dev.vars / .env の最新状態を反映）
  function getLatestEnv(): Record<string, string | undefined> {
    let fileEnv: Record<string, string> = {};
    if (fs.existsSync(envPath)) {
      try {
        fileEnv = dotenv.parse(fs.readFileSync(envPath, 'utf-8'));
      } catch (error) {
        console.warn('[server] .env の読み込みに失敗しました:', error);
      }
    } else if (fs.existsSync(devVarsPath)) {
      try {
        fileEnv = dotenv.parse(fs.readFileSync(devVarsPath, 'utf-8'));
      } catch (error) {
        console.warn('[server] .dev.vars の読み込みに失敗しました:', error);
      }
    }

    return {
      ...(options.baseEnv ?? process.env),
      ...fileEnv,
    };
  }

  const serverApp = new Hono<{ Bindings: Bindings }>();

  // 0. セキュリティ関連ヘッダー（静的ファイル・SPA フォールバックにも付与）
  serverApp.use('*', secureHeaders(SECURE_HEADERS_OPTIONS));

  // HTML 応答用 CSP。Pages の dist/_headers と同じく、dist/index.html のインラインスクリプトのハッシュから作る
  // 起動中に再ビルドしても追従するよう、index.html の更新日時が変わったときだけ再計算する
  const indexHtmlPath = path.join(distDir, 'index.html');
  let cspCache: { mtimeMs: number; policy: string } | null = null;

  function getContentSecurityPolicy(): string | null {
    try {
      const { mtimeMs } = fs.statSync(indexHtmlPath);
      if (cspCache?.mtimeMs !== mtimeMs) {
        cspCache = { mtimeMs, policy: buildContentSecurityPolicy(fs.readFileSync(indexHtmlPath, 'utf-8')) };
      }
      return cspCache.policy;
    } catch {
      // 未ビルド（dist/index.html がない）の場合は付与しない
      return null;
    }
  }

  serverApp.use('*', async (c, next) => {
    await next();
    if (!c.req.path.startsWith('/api/') && !c.res.headers.has(CSP_HEADER_NAME)) {
      const policy = getContentSecurityPolicy();
      if (policy) {
        c.header(CSP_HEADER_NAME, policy);
      }
    }
  });

  // 1. 環境変数の注入（最新の .dev.vars / .env を c.env に透過的に注入）
  // 静的ファイル配信ではファイルを読む必要がないため、API リクエストに限定する
  serverApp.use('/api/*', async (c, next) => {
    const current = (c.env || {}) as Partial<Bindings>;
    const latest = getLatestEnv();

    // Hono の c.env に Node.js 実行時の .env/.dev.vars の最新値を注入する
    c.env = {
      NOTION_API_KEY: (current.NOTION_API_KEY ?? latest.NOTION_API_KEY ?? '').trim(),
      NOTION_POSTS_DATABASE_ID: (current.NOTION_POSTS_DATABASE_ID ?? latest.NOTION_POSTS_DATABASE_ID ?? '').trim(),
      NOTION_TAGS_DATABASE_ID: (current.NOTION_TAGS_DATABASE_ID ?? latest.NOTION_TAGS_DATABASE_ID ?? '').trim(),
      NOTION_TAGS_LIMIT: (current.NOTION_TAGS_LIMIT ?? latest.NOTION_TAGS_LIMIT ?? '').trim(),
      NOTION_DAILY_REPORT_DATABASE_ID: (current.NOTION_DAILY_REPORT_DATABASE_ID ?? latest.NOTION_DAILY_REPORT_DATABASE_ID ?? '').trim(),
      CF_ACCESS_TEAM_DOMAIN: (current.CF_ACCESS_TEAM_DOMAIN ?? latest.CF_ACCESS_TEAM_DOMAIN ?? '').trim(),
      CF_ACCESS_AUD: (current.CF_ACCESS_AUD ?? latest.CF_ACCESS_AUD ?? '').trim(),
    };
    await next();
  });

  // 2. 共通BFF API ルートをマウント
  serverApp.route('/', apiApp);

  // 3. 静的ファイル配信（常に空でない絶対パスを root に渡し、cwd との一致による "/" 参照を防ぐ）
  serverApp.use(
    '/*',
    serveStatic({
      root: distDir,
    })
  );

  // 4. SPA フォールバック (API 以外のリクエストで静的ファイルが見つからない場合は index.html を返却)
  serverApp.get('*', (c) => {
    if (fs.existsSync(indexHtmlPath)) {
      const html = fs.readFileSync(indexHtmlPath, 'utf-8');
      return c.html(html);
    }
    return c.text('Not Found (dist/index.html is missing. Run `npm run build` first)', 404);
  });

  return serverApp;
}
