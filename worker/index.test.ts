import { describe, it, expect } from 'vitest';
import worker from './index.ts';

const ORIGIN = 'http://localhost';

describe('Cloudflare Workers エントリポイント (worker.fetch)', () => {
  it('GET /api/health が 200 JSON とセキュリティヘッダーを返す', async () => {
    const res = await worker.fetch(new Request(`${ORIGIN}/api/health`));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toMatchObject({
      status: 'ok',
      service: 'post-notion-bff',
    });
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
  });

  it('未定義ルート GET /api/unknown が 404 JSON を返す', async () => {
    const res = await worker.fetch(new Request(`${ORIGIN}/api/unknown`));
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({
      error: 'Not Found',
      message: '指定された API エンドポイントは存在しません',
    });
  });
});
