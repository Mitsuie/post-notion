import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createServerApp } from './app.ts';
import { computeInlineScriptHashes, CSP_HEADER_NAME } from '../scripts/csp.ts';

const ORIGIN = 'http://localhost';
const SAMPLE_HTML_V1 = '<!DOCTYPE html><html><head><script>console.log("v1");</script></head><body>ok</body></html>';
const SAMPLE_HTML_V2 = '<!DOCTYPE html><html><head><script>console.log("v2");</script></head><body>ok2</body></html>';

const tempDirs: string[] = [];

function createTempWorkspace(options?: { withDist?: boolean; html?: string }) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'post-notion-server-test-'));
  tempDirs.push(rootDir);
  const distDir = path.join(rootDir, 'dist');
  if (options?.withDist ?? true) {
    fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), options?.html ?? SAMPLE_HTML_V1, 'utf-8');
    fs.writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log("asset");', 'utf-8');
  }
  return { rootDir, distDir };
}

afterEach(() => {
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
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-frame-options')).toBe('DENY');
    }
  });

  it('静的アセット（/assets/app.js）を配信し、セキュリティヘッダーを付与する', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });

    const res = await app.request(`${ORIGIN}/assets/app.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('javascript');
    expect(await res.text()).toBe('console.log("asset");');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
  });

  it('上位ディレクトリ参照（/../package.json）でファイル内容を露出せず SPA フォールバックになる', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });

    const res = await app.request(`${ORIGIN}/../package.json`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SAMPLE_HTML_V1);
  });

  it('dist/index.html の更新（mtimeMs 変化）に追従して CSP ハッシュを再計算する', async () => {
    const { rootDir, distDir } = createTempWorkspace({ html: SAMPLE_HTML_V1 });
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });
    const indexPath = path.join(distDir, 'index.html');

    const res1 = await app.request(`${ORIGIN}/`);
    const [hash1] = computeInlineScriptHashes(SAMPLE_HTML_V1);
    expect(res1.headers.get(CSP_HEADER_NAME)).toContain(hash1);

    fs.writeFileSync(indexPath, SAMPLE_HTML_V2, 'utf-8');
    // ファイルシステムの時刻粒度に左右されないよう mtime を明示的に進める
    const nextTime = new Date(Date.now() + 5000);
    fs.utimesSync(indexPath, nextTime, nextTime);

    const res2 = await app.request(`${ORIGIN}/`);
    const [hash2] = computeInlineScriptHashes(SAMPLE_HTML_V2);
    expect(res2.headers.get(CSP_HEADER_NAME)).toContain(hash2);
    expect(res2.headers.get(CSP_HEADER_NAME)).not.toContain(hash1);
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

  it('/api/health と未定義 /api/* が API として処理され、API 専用 CSP を返す', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({ cwd: rootDir, distDir, baseEnv: {} });

    const healthRes = await app.request(`${ORIGIN}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toMatchObject({ status: 'ok', service: 'post-notion-bff' });
    expect(healthRes.headers.get(CSP_HEADER_NAME)).toBe("default-src 'none'; frame-ancestors 'none'");

    const notFoundRes = await app.request(`${ORIGIN}/api/unknown`);
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.headers.get('content-type')).toContain('application/json');
    expect(notFoundRes.headers.get(CSP_HEADER_NAME)).toBe("default-src 'none'; frame-ancestors 'none'");
  });

  it('.env と .dev.vars から c.env へ環境変数を注入し、.env を優先・更新へ追従する', async () => {
    const { rootDir, distDir } = createTempWorkspace();
    const app = createServerApp({
      cwd: rootDir,
      distDir,
      baseEnv: { NOTION_API_KEY: 'base-key' },
    });

    // 初期状態（ファイルなし）: Posts DB 未設定のため false
    let res = await app.request(`${ORIGIN}/api/config`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ tagsConfigured: false, dailyReportConfigured: false });

    // .dev.vars のみ存在する場合
    fs.writeFileSync(
      path.join(rootDir, '.dev.vars'),
      'NOTION_POSTS_DATABASE_ID=" posts-db "\nNOTION_TAGS_DATABASE_ID=" tags-db "\n',
      'utf-8'
    );
    res = await app.request(`${ORIGIN}/api/config`);
    expect(await res.json()).toEqual({ tagsConfigured: true, dailyReportConfigured: false });

    // .env も存在する場合は .env を優先する（.dev.vars の TAGS_DB は読まれない）
    fs.writeFileSync(
      path.join(rootDir, '.env'),
      'NOTION_POSTS_DATABASE_ID=" posts-db "\nNOTION_DAILY_REPORT_DATABASE_ID=" daily-db "\n',
      'utf-8'
    );
    res = await app.request(`${ORIGIN}/api/config`);
    expect(await res.json()).toEqual({ tagsConfigured: false, dailyReportConfigured: true });
  });
});
