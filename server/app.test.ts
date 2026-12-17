import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServerApp } from './app.ts';
import { computeInlineScriptHashes, CSP_HEADER_NAME } from '../scripts/csp.ts';

const ORIGIN = 'http://localhost';
const SAMPLE_HTML_V1 = '<!DOCTYPE html><html><head><script>console.log("v1");</script></head><body>ok</body></html>';
const SAMPLE_HTML_V2 = '<!DOCTYPE html><html><head><script>console.log("v2");</script></head><body>ok2</body></html>';
const OUTER_PACKAGE_JSON = '{"name":"outer-secret-package"}';
const OUTER_SECRET = 'TOP_SECRET_OUTSIDE_DIST';

const tempDirs: string[] = [];

function createTempWorkspace(options?: { withDist?: boolean; html?: string }) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'post-notion-server-test-'));
  tempDirs.push(rootDir);

  // distDir 外の実在ファイル（トラバーサル非露出の検証用）
  fs.writeFileSync(path.join(rootDir, 'package.json'), OUTER_PACKAGE_JSON, 'utf-8');
  fs.writeFileSync(path.join(rootDir, 'secret.txt'), OUTER_SECRET, 'utf-8');

  const distDir = path.join(rootDir, 'dist');
  if (options?.withDist ?? true) {
    fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), options?.html ?? SAMPLE_HTML_V1, 'utf-8');
    fs.writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log("asset");', 'utf-8');
  }
  return { rootDir, distDir };
}

function expectCommonSecurityHeaders(res: Response) {
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('x-frame-options')).toBe('DENY');
  expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(res.headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Node.js サーバーアプリ (createServerApp)', () => {
  it('GET / および SPA フォールバックで index.html・HTML 用 CSP・セキュリティヘッダーを返す', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });
    const [expectedHash] = computeInlineScriptHashes(SAMPLE_HTML_V1);

    for (const reqPath of ['/', '/posts/123']) {
      const res = await app.request(`${ORIGIN}${reqPath}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');
      expect(await res.text()).toBe(SAMPLE_HTML_V1);
      expect(res.headers.get(CSP_HEADER_NAME)).toContain(expectedHash);
      expectCommonSecurityHeaders(res);
    }
  });

  it('静的アセット（/assets/app.js）を配信し、セキュリティヘッダーと CSP を付与する', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });
    const [expectedHash] = computeInlineScriptHashes(SAMPLE_HTML_V1);

    const res = await app.request(`${ORIGIN}/assets/app.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('javascript');
    expect(await res.text()).toBe('console.log("asset");');
    expect(res.headers.get(CSP_HEADER_NAME)).toContain(expectedHash);
    expectCommonSecurityHeaders(res);
  });

  it('HEAD リクエストで 200 と空ボディ・ヘッダーを返す', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });

    for (const reqPath of ['/', '/assets/app.js', '/posts/123', '/api/health']) {
      const res = await app.request(`${ORIGIN}${reqPath}`, { method: 'HEAD' });
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('');
      expectCommonSecurityHeaders(res);
    }
  });

  it('非 API パスの非 GET リクエストは SPA フォールバックせず 404 になる', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });

    for (const [method, reqPath] of [
      ['POST', '/'],
      ['PATCH', '/posts/123'],
    ] as const) {
      const res = await app.request(`${ORIGIN}${reqPath}`, { method });
      expect(res.status).toBe(404);
    }
  });

  it('トラバーサル経路（URL 正規化されない形式を含む）で dist 外のファイル内容を露出しない', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });

    const traversalPaths = [
      '/%2e%2e%2fpackage.json',
      '/%252e%252e/package.json',
      '/..%5cpackage.json',
      '/assets/%2e%2e%2f%2e%2e%2fsecret.txt',
    ];
    for (const reqPath of traversalPaths) {
      const res = await app.request(`${ORIGIN}${reqPath}`);
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toBe(SAMPLE_HTML_V1);
      expect(body).not.toContain(OUTER_PACKAGE_JSON);
      expect(body).not.toContain(OUTER_SECRET);
    }
  });

  it('distDir が process.cwd() と一致する場合でも OS ルート配下のファイルが露出しない', async () => {
    const { distDir } = createTempWorkspace();
    vi.spyOn(process, 'cwd').mockReturnValue(distDir);
    const app = createServerApp({ cwd: distDir, distDir, baseEnv: {} });

    // 本テストファイル自身（distDir 外の実在ファイル）への絶対パス形式を要求しても SPA フォールバックになる
    const selfPath = fileURLToPath(import.meta.url).replace(/\\/g, '/');
    const targetPath = selfPath.startsWith('/') ? selfPath : `/${selfPath}`;
    const res = await app.request(`${ORIGIN}${targetPath}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SAMPLE_HTML_V1);
  });

  it('options.distDir の相対パス解決（cwd 基点）と空文字時の DEFAULT_DIST_DIR フォールバックが機能する', async () => {
    const { rootDir } = createTempWorkspace({ withDist: false });
    const customDist = path.join(rootDir, 'custom-dist');
    fs.mkdirSync(customDist, { recursive: true });
    fs.writeFileSync(path.join(customDist, 'index.html'), SAMPLE_HTML_V2, 'utf-8');

    const relativeApp = createServerApp({ cwd: rootDir, distDir: 'custom-dist', baseEnv: {} });
    const relativeRes = await relativeApp.request(`${ORIGIN}/`);
    expect(relativeRes.status).toBe(200);
    expect(await relativeRes.text()).toBe(SAMPLE_HTML_V2);

    // rootDir/index.html を置いても distDir: '' は cwd 相対ではなく DEFAULT_DIST_DIR にフォールバックする
    fs.writeFileSync(path.join(rootDir, 'index.html'), SAMPLE_HTML_V1, 'utf-8');
    const emptyDistApp = createServerApp({ cwd: rootDir, distDir: '', baseEnv: {} });
    const emptyDistRes = await emptyDistApp.request(`${ORIGIN}/`);
    expect(await emptyDistRes.text()).not.toBe(SAMPLE_HTML_V1);
  });

  it('dist/index.html の更新（mtimeMs 変化）および削除に追従して CSP を切り替える', async () => {
    const { rootDir, distDir } = createTempWorkspace({ html: SAMPLE_HTML_V1 });
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });
    const indexPath = path.join(distDir, 'index.html');
    const [hash1] = computeInlineScriptHashes(SAMPLE_HTML_V1);
    const [hash2] = computeInlineScriptHashes(SAMPLE_HTML_V2);

    const res1 = await app.request(`${ORIGIN}/`);
    expect(res1.headers.get(CSP_HEADER_NAME)).toContain(hash1);

    fs.writeFileSync(indexPath, SAMPLE_HTML_V2, 'utf-8');
    // ファイルシステムの時刻粒度に左右されないよう mtime を明示的に進める
    const nextTime = new Date(Date.now() + 5000);
    fs.utimesSync(indexPath, nextTime, nextTime);

    for (const reqPath of ['/', '/posts/123']) {
      const res2 = await app.request(`${ORIGIN}${reqPath}`);
      expect(res2.headers.get(CSP_HEADER_NAME)).toContain(hash2);
      expect(res2.headers.get(CSP_HEADER_NAME)).not.toContain(hash1);
    }

    fs.rmSync(indexPath);
    const res3 = await app.request(`${ORIGIN}/posts/123`);
    expect(res3.status).toBe(404);
    expect(await res3.text()).toContain('dist/index.html is missing');
    expect(res3.headers.get(CSP_HEADER_NAME)).toBeNull();
  });

  it('未ビルド（dist/index.html なし）の場合は 404 テキストを返し、CSP は付与しない', async () => {
    const { rootDir, distDir } = createTempWorkspace({ withDist: false });
    fs.mkdirSync(distDir, { recursive: true });
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });

    const res = await app.request(`${ORIGIN}/`);
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('dist/index.html is missing');
    expect(res.headers.get(CSP_HEADER_NAME)).toBeNull();
  });

  it('/api/* の GET・未定義 404・CSRF/Content-Type 検証が apiApp と統合されて機能する', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });

    const healthRes = await app.request(`${ORIGIN}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toMatchObject({ status: 'ok', service: 'post-notion-bff' });
    expect(healthRes.headers.get(CSP_HEADER_NAME)).toBe("default-src 'none'; frame-ancestors 'none'");

    const notFoundGet = await app.request(`${ORIGIN}/api/unknown`);
    expect(notFoundGet.status).toBe(404);
    expect(notFoundGet.headers.get('content-type')).toContain('application/json');
    expect(notFoundGet.headers.get(CSP_HEADER_NAME)).toBe("default-src 'none'; frame-ancestors 'none'");

    const csrfRes = await app.request(`${ORIGIN}/api/posts`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'x=1',
    });
    expect(csrfRes.status).toBe(403);

    const unsupportedRes = await app.request(`${ORIGIN}/api/posts`, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'text/plain' },
      body: 'x',
    });
    expect(unsupportedRes.status).toBe(415);

    const notFoundPost = await app.request(`${ORIGIN}/api/unknown`, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(notFoundPost.status).toBe(404);
    expect(notFoundPost.headers.get('content-type')).toContain('application/json');
    expect(notFoundPost.headers.get(CSP_HEADER_NAME)).toBe("default-src 'none'; frame-ancestors 'none'");
  });

  it('.env / .dev.vars / baseEnv / c.env の優先順・トリム・削除追従が仕様どおり動作する', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const envPath = path.join(rootDir, '.env');
    const devVarsPath = path.join(rootDir, '.dev.vars');
    const app = createServerApp({
      cwd: rootDir,
      distDir,
      baseEnv: {
        NOTION_API_KEY: 'base-key',
        NOTION_POSTS_DATABASE_ID: 'base-posts',
        NOTION_TAGS_DATABASE_ID: 'base-tags',
      },
    });

    // baseEnv のみが参照される状態
    let res = await app.request(`${ORIGIN}/api/config`);
    expect(await res.json()).toEqual({ tagsConfigured: true, dailyReportConfigured: false });

    // .dev.vars のみ存在する場合（baseEnv を上書きし、空白トリム後に空文字なら false）
    fs.writeFileSync(
      devVarsPath,
      'NOTION_TAGS_DATABASE_ID="   "\nNOTION_DAILY_REPORT_DATABASE_ID=" daily-db "\n',
      'utf-8'
    );
    res = await app.request(`${ORIGIN}/api/config`);
    expect(await res.json()).toEqual({ tagsConfigured: false, dailyReportConfigured: true });

    // .env も存在する場合は .env を優先し、.dev.vars は参照しない
    fs.writeFileSync(
      envPath,
      'NOTION_TAGS_DATABASE_ID=" tags-db "\nNOTION_DAILY_REPORT_DATABASE_ID=""\n',
      'utf-8'
    );
    res = await app.request(`${ORIGIN}/api/config`);
    expect(await res.json()).toEqual({ tagsConfigured: true, dailyReportConfigured: false });

    // c.env（第3引数）は空文字 "" でも fileEnv / baseEnv より優先される（?? 演算子）
    res = await app.request(`${ORIGIN}/api/config`, {}, { NOTION_TAGS_DATABASE_ID: '' });
    expect(await res.json()).toEqual({ tagsConfigured: false, dailyReportConfigured: false });

    // .env 削除後は .dev.vars へ戻る
    fs.rmSync(envPath);
    res = await app.request(`${ORIGIN}/api/config`);
    expect(await res.json()).toEqual({ tagsConfigured: false, dailyReportConfigured: true });
  });

  it('CF_ACCESS_* の注入と空白トリムが /api/health の認証判定に反映される', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const envPath = path.join(rootDir, '.env');
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });

    // 片側のみ設定（前後空白付き）→ 500
    fs.writeFileSync(envPath, 'CF_ACCESS_TEAM_DOMAIN=" myteam.cloudflareaccess.com "\nCF_ACCESS_AUD="   "\n', 'utf-8');
    const incompleteRes = await app.request(`${ORIGIN}/api/health`);
    expect(incompleteRes.status).toBe(500);

    // 両方設定（前後空白付き）→ トークンなしで 401
    fs.writeFileSync(
      envPath,
      'CF_ACCESS_TEAM_DOMAIN=" myteam.cloudflareaccess.com "\nCF_ACCESS_AUD=" test-aud "\n',
      'utf-8'
    );
    const unauthorizedRes = await app.request(`${ORIGIN}/api/health`);
    expect(unauthorizedRes.status).toBe(401);
  });

  it('.env / .dev.vars の読み込みに失敗してもクラッシュせず警告ログを出してフォールバックする', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const app = createServerApp({
      cwd: rootDir,
      distDir,
      baseEnv: {
        NOTION_API_KEY: 'base-key',
        NOTION_POSTS_DATABASE_ID: 'base-posts',
        NOTION_TAGS_DATABASE_ID: 'base-tags',
      },
    });

    // .env をディレクトリにして readFileSync で EISDIR を発生させる
    const envDir = path.join(rootDir, '.env');
    fs.mkdirSync(envDir);
    fs.writeFileSync(path.join(rootDir, '.dev.vars'), 'NOTION_DAILY_REPORT_DATABASE_ID=daily-db\n', 'utf-8');

    const res1 = await app.request(`${ORIGIN}/api/config`);
    expect(res1.status).toBe(200);
    // .env 読み込み失敗時は .dev.vars へフォールバックせず baseEnv が使われる
    expect(await res1.json()).toEqual({ tagsConfigured: true, dailyReportConfigured: false });
    expect(warnSpy).toHaveBeenCalledWith('[server] .env の読み込みに失敗しました:', expect.anything());

    // .env を削除し、今度は .dev.vars をディレクトリにして失敗させる
    fs.rmSync(envDir, { recursive: true });
    fs.rmSync(path.join(rootDir, '.dev.vars'));
    fs.mkdirSync(path.join(rootDir, '.dev.vars'));

    const res2 = await app.request(`${ORIGIN}/api/config`);
    expect(res2.status).toBe(200);
    expect(await res2.json()).toEqual({ tagsConfigured: true, dailyReportConfigured: false });
    expect(warnSpy).toHaveBeenCalledWith('[server] .dev.vars の読み込みに失敗しました:', expect.anything());
  });

  it('options.baseEnv 省略時は process.env を参照する', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    vi.stubEnv('NOTION_API_KEY', 'proc-key');
    vi.stubEnv('NOTION_POSTS_DATABASE_ID', 'proc-posts');
    vi.stubEnv('NOTION_TAGS_DATABASE_ID', 'proc-tags');
    vi.stubEnv('NOTION_DAILY_REPORT_DATABASE_ID', '');

    const app = createServerApp({ cwd: rootDir, distDir });
    const res = await app.request(`${ORIGIN}/api/config`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ tagsConfigured: true, dailyReportConfigured: false });
  });
});
