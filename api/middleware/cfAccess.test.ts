import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import type { webcrypto } from 'node:crypto';
import { Hono } from 'hono';
import type { Bindings } from '../types.ts';
import { cfAccessMiddleware, clearJwksCache, normalizeTeamDomain } from './cfAccess.ts';

type KeyFixture = {
  kid: string;
  privateKey: webcrypto.CryptoKey;
  publicJwk: webcrypto.JsonWebKey & { kid: string };
};

const TEAM_DOMAIN = 'myteam.cloudflareaccess.com';
const ISSUER = `https://${TEAM_DOMAIN}`;
const JWKS_URL = `${ISSUER}/cdn-cgi/access/certs`;
const AUD = 'test-aud-1234567890';

const textEncoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeJsonBase64Url(value: unknown): string {
  return toBase64Url(textEncoder.encode(JSON.stringify(value)));
}

async function generateRsaFixture(kid: string): Promise<KeyFixture> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );
  const exported = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  return {
    kid,
    privateKey: keyPair.privateKey,
    publicJwk: { ...exported, kid },
  };
}

async function signJwt(
  fixture: KeyFixture,
  payloadOverrides: Record<string, unknown> = {},
  headerOverrides: Record<string, unknown> = {}
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT', kid: fixture.kid, ...headerOverrides };
  const payload = {
    iss: ISSUER,
    aud: [AUD],
    exp: nowSec + 300,
    iat: nowSec,
    sub: 'user-1',
    ...payloadOverrides,
  };
  const signingInput = `${encodeJsonBase64Url(header)}.${encodeJsonBase64Url(payload)}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    fixture.privateKey,
    textEncoder.encode(signingInput)
  );
  return `${signingInput}.${toBase64Url(new Uint8Array(signature))}`;
}

function createTestApp() {
  const app = new Hono<{ Bindings: Bindings }>();
  app.use('/api/*', cfAccessMiddleware());
  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  app.get('/api/posts', (c) => c.json({ posts: [] }));
  return app;
}

function createEnv(overrides: Partial<Bindings> = {}): Bindings {
  return {
    NOTION_API_KEY: 'secret_test',
    NOTION_POSTS_DATABASE_ID: 'db_test',
    CF_ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
    CF_ACCESS_AUD: AUD,
    ...overrides,
  };
}

describe('normalizeTeamDomain', () => {
  it('https:// と末尾スラッシュを除去する', () => {
    expect(normalizeTeamDomain('https://myteam.cloudflareaccess.com/')).toBe('myteam.cloudflareaccess.com');
    expect(normalizeTeamDomain('  https://myteam.cloudflareaccess.com///  ')).toBe('myteam.cloudflareaccess.com');
    expect(normalizeTeamDomain('myteam.cloudflareaccess.com')).toBe('myteam.cloudflareaccess.com');
  });
});

describe('cfAccessMiddleware', () => {
  let key1: KeyFixture;
  let key2: KeyFixture;

  beforeAll(async () => {
    key1 = await generateRsaFixture('key-1');
    key2 = await generateRsaFixture('key-2');
  });

  beforeEach(() => {
    clearJwksCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('両環境変数が未設定または空文字のときは検証をスキップして通過する', async () => {
    const app = createTestApp();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const resUnset = await app.request('http://localhost/api/posts', {}, {
      NOTION_API_KEY: 'secret_test',
      NOTION_POSTS_DATABASE_ID: 'db_test',
    });
    expect(resUnset.status).toBe(200);

    const resEmpty = await app.request(
      'http://localhost/api/health',
      {},
      createEnv({ CF_ACCESS_TEAM_DOMAIN: '  ', CF_ACCESS_AUD: '' })
    );
    expect(resEmpty.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('片側のみ設定されている場合は fail-closed で 500 を返す', async () => {
    const app = createTestApp();

    const resOnlyDomain = await app.request(
      'http://localhost/api/health',
      {},
      createEnv({ CF_ACCESS_AUD: '' })
    );
    expect(resOnlyDomain.status).toBe(500);
    expect(await resOnlyDomain.json()).toMatchObject({ error: 'Access configuration incomplete' });

    const resOnlyAud = await app.request(
      'http://localhost/api/posts',
      {},
      createEnv({ CF_ACCESS_TEAM_DOMAIN: undefined })
    );
    expect(resOnlyAud.status).toBe(500);
    expect(await resOnlyAud.json()).toMatchObject({ error: 'Access configuration incomplete' });
  });

  it('CF_ACCESS_TEAM_DOMAIN が正規化後に空になる場合は 500 を返す', async () => {
    const app = createTestApp();
    const res = await app.request(
      'http://localhost/api/health',
      {},
      createEnv({ CF_ACCESS_TEAM_DOMAIN: 'https:///' })
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: 'Access configuration incomplete' });
  });

  it('有効な JWT（aud 配列・文字列両対応）で /api/health・/api/posts ともに通過する', async () => {
    const app = createTestApp();
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ keys: [key1.publicJwk] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const jwtWithArrayAud = await signJwt(key1, { aud: ['other-aud', AUD], name: 'テストユーザー' });
    const resHealth = await app.request(
      'http://localhost/api/health',
      { headers: { 'Cf-Access-Jwt-Assertion': jwtWithArrayAud } },
      createEnv({ CF_ACCESS_TEAM_DOMAIN: `https://${TEAM_DOMAIN}/` })
    );
    expect(resHealth.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(JWKS_URL);

    const jwtWithStringAud = await signJwt(key1, { aud: AUD });
    const resPosts = await app.request(
      'http://localhost/api/posts',
      { headers: { 'cf-access-jwt-assertion': jwtWithStringAud } },
      createEnv()
    );
    expect(resPosts.status).toBe(200);
  });

  it('クロックスキュー（±60秒）内の exp / nbf は有効とみなす', async () => {
    const app = createTestApp();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ keys: [key1.publicJwk] }), { status: 200 }))
    );

    const nowSec = Math.floor(Date.now() / 1000);
    const jwt = await signJwt(key1, { exp: nowSec - 30, nbf: nowSec + 30 });
    const res = await app.request(
      'http://localhost/api/health',
      { headers: { 'Cf-Access-Jwt-Assertion': jwt } },
      createEnv()
    );
    expect(res.status).toBe(200);
  });

  it('Cf-Access-Jwt-Assertion 欠如や形式不正は 401 を返す', async () => {
    const app = createTestApp();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const resMissing = await app.request('http://localhost/api/health', {}, createEnv());
    expect(resMissing.status).toBe(401);

    const resMalformed = await app.request(
      'http://localhost/api/posts',
      { headers: { 'Cf-Access-Jwt-Assertion': 'not-a-jwt' } },
      createEnv()
    );
    expect(resMalformed.status).toBe(401);

    const resBadAlg = await app.request(
      'http://localhost/api/posts',
      { headers: { 'Cf-Access-Jwt-Assertion': await signJwt(key1, {}, { alg: 'HS256' }) } },
      createEnv()
    );
    expect(resBadAlg.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('期限切れ・未来 nbf・不正 aud・不正 iss は 401 を返す', async () => {
    const app = createTestApp();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ keys: [key1.publicJwk] }), { status: 200 }))
    );

    const nowSec = Math.floor(Date.now() / 1000);

    const expiredJwt = await signJwt(key1, { exp: nowSec - 61 });
    expect(
      (
        await app.request(
          'http://localhost/api/posts',
          { headers: { 'Cf-Access-Jwt-Assertion': expiredJwt } },
          createEnv()
        )
      ).status
    ).toBe(401);

    const futureNbfJwt = await signJwt(key1, { nbf: nowSec + 61 });
    expect(
      (
        await app.request(
          'http://localhost/api/posts',
          { headers: { 'Cf-Access-Jwt-Assertion': futureNbfJwt } },
          createEnv()
        )
      ).status
    ).toBe(401);

    const badAudJwt = await signJwt(key1, { aud: 'wrong-aud' });
    expect(
      (
        await app.request(
          'http://localhost/api/posts',
          { headers: { 'Cf-Access-Jwt-Assertion': badAudJwt } },
          createEnv()
        )
      ).status
    ).toBe(401);

    const badIssJwt = await signJwt(key1, { iss: 'https://other.cloudflareaccess.com' });
    expect(
      (
        await app.request(
          'http://localhost/api/posts',
          { headers: { 'Cf-Access-Jwt-Assertion': badIssJwt } },
          createEnv()
        )
      ).status
    ).toBe(401);
  });

  it('署名改ざんや別鍵署名、JWKS 取得失敗時は 401 を返す', async () => {
    const app = createTestApp();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ keys: [key1.publicJwk] }), { status: 200 }))
    );

    // 署名改ざん（先頭文字を書き換えて署名バイト列を確実に変化させる）
    const validJwt = await signJwt(key1);
    const [h, p, s] = validJwt.split('.');
    const tamperedSig = (s.startsWith('A') ? 'B' : 'A') + s.slice(1);
    const tamperedRes = await app.request(
      'http://localhost/api/posts',
      { headers: { 'Cf-Access-Jwt-Assertion': `${h}.${p}.${tamperedSig}` } },
      createEnv()
    );
    expect(tamperedRes.status).toBe(401);

    // kid は key-1 だが実際の署名は key-2 の秘密鍵
    const mismatchedKeyJwt = await signJwt(key2, {}, { kid: key1.kid });
    const mismatchedRes = await app.request(
      'http://localhost/api/posts',
      { headers: { 'Cf-Access-Jwt-Assertion': mismatchedKeyJwt } },
      createEnv()
    );
    expect(mismatchedRes.status).toBe(401);

    // JWKS 取得失敗（キャッシュをクリアして fetch 500 を返す）
    clearJwksCache();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Server Error', { status: 500 })));
    const fetchFailRes = await app.request(
      'http://localhost/api/posts',
      { headers: { 'Cf-Access-Jwt-Assertion': validJwt } },
      createEnv()
    );
    expect(fetchFailRes.status).toBe(401);
  });

  it('JWKS キャッシュヒット時は再 fetch せず、未知の kid 時のみ 1 回再取得して鍵ローテーションに追従する', async () => {
    const app = createTestApp();
    let activeKeys = [key1.publicJwk];
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ keys: activeKeys }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const jwt1 = await signJwt(key1);
    const jwt2 = await signJwt(key2);
    const jwtUnknown = await signJwt(key2, {}, { kid: 'unknown-kid' });

    // 1回目: キャッシュミスのため fetch 1回
    expect(
      (await app.request('http://localhost/api/posts', { headers: { 'Cf-Access-Jwt-Assertion': jwt1 } }, createEnv()))
        .status
    ).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 2回目: 同じ kid のためキャッシュヒット（fetch 増えず）
    expect(
      (await app.request('http://localhost/api/health', { headers: { 'Cf-Access-Jwt-Assertion': jwt1 } }, createEnv()))
        .status
    ).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 鍵ローテーション発生: JWKS が key2 を返すようになり、key2 の JWT が届く
    activeKeys = [key2.publicJwk];
    expect(
      (await app.request('http://localhost/api/posts', { headers: { 'Cf-Access-Jwt-Assertion': jwt2 } }, createEnv()))
        .status
    ).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // ローテーション後の key2 もキャッシュされる
    expect(
      (await app.request('http://localhost/api/posts', { headers: { 'Cf-Access-Jwt-Assertion': jwt2 } }, createEnv()))
        .status
    ).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // それでも存在しない未知 kid は再取得 1 回後に 401
    expect(
      (
        await app.request(
          'http://localhost/api/posts',
          { headers: { 'Cf-Access-Jwt-Assertion': jwtUnknown } },
          createEnv()
        )
      ).status
    ).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('JWKS キャッシュ TTL（10分）経過後は再 fetch する', async () => {
    const app = createTestApp();
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ keys: [key1.publicJwk] }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const baseTime = Date.now();
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(baseTime);
    const jwt1 = await signJwt(key1, { exp: Math.floor(baseTime / 1000) + 3600 });

    expect(
      (await app.request('http://localhost/api/health', { headers: { 'Cf-Access-Jwt-Assertion': jwt1 } }, createEnv()))
        .status
    ).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 10分 + 1ms 経過
    nowSpy.mockReturnValue(baseTime + 10 * 60 * 1000 + 1);
    expect(
      (await app.request('http://localhost/api/health', { headers: { 'Cf-Access-Jwt-Assertion': jwt1 } }, createEnv()))
        .status
    ).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
