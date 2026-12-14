import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { Bindings } from '../types.ts';

const CLOCK_SKEW_SECONDS = 60;
const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;

type AccessJwk = {
  kty: string;
  alg?: string;
  use?: string;
  key_ops?: string[];
  ext?: boolean;
  n?: string;
  e?: string;
  kid?: unknown;
};

type JwksCacheEntry = {
  keys: AccessJwk[];
  expiresAt: number;
};

const jwksCache = new Map<string, JwksCacheEntry>();
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * JWKS インメモリキャッシュをクリアする（主にユニットテスト用）
 */
export function clearJwksCache(): void {
  jwksCache.clear();
}

/**
 * CF_ACCESS_TEAM_DOMAIN を先頭プロトコルと末尾スラッシュを除いたホスト名へ正規化する
 */
export function normalizeTeamDomain(raw: string): string {
  return raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function unauthorized(c: Context<{ Bindings: Bindings }>) {
  return c.json(
    {
      error: 'Unauthorized',
      message: '有効な Cloudflare Access 認証トークンが必要です',
    },
    401
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeBase64UrlBytes(segment: string): Uint8Array {
  if (!/^[A-Za-z0-9\-_]+$/.test(segment)) {
    throw new Error('Invalid base64url segment');
  }
  const padded = segment
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(segment.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtJsonPart(segment: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(textDecoder.decode(decodeBase64UrlBytes(segment)));
  if (!isPlainObject(parsed)) {
    throw new Error('JWT segment is not a JSON object');
  }
  return parsed;
}

function hasExpectedAudience(aud: unknown, expectedAud: string): boolean {
  if (typeof aud === 'string') {
    return aud === expectedAud;
  }
  if (Array.isArray(aud)) {
    return aud.some((item) => typeof item === 'string' && item === expectedAud);
  }
  return false;
}

function pickRsaKey(keys: AccessJwk[], kid: string): AccessJwk | null {
  return (
    keys.find(
      (key) =>
        key.kid === kid &&
        key.kty === 'RSA' &&
        (key.alg === undefined || key.alg === 'RS256')
    ) ?? null
  );
}

async function fetchJwks(jwksUrl: string): Promise<AccessJwk[] | null> {
  try {
    const res = await fetch(jwksUrl);
    if (!res.ok) return null;
    const body = (await res.json()) as { keys?: unknown };
    if (!isPlainObject(body) || !Array.isArray(body.keys)) return null;
    return body.keys.filter((key): key is AccessJwk => isPlainObject(key));
  } catch {
    return null;
  }
}

async function findSigningKey(
  teamDomain: string,
  jwksUrl: string,
  kid: string
): Promise<AccessJwk | null> {
  const now = Date.now();
  const cached = jwksCache.get(teamDomain);
  if (cached && cached.expiresAt > now) {
    const hit = pickRsaKey(cached.keys, kid);
    if (hit) {
      return hit;
    }
    // 未知の kid の場合は Cloudflare 側の鍵ローテーションを想定し 1 回だけ強制再取得する
    const refreshed = await fetchJwks(jwksUrl);
    if (!refreshed) {
      return null;
    }
    jwksCache.set(teamDomain, { keys: refreshed, expiresAt: Date.now() + JWKS_CACHE_TTL_MS });
    return pickRsaKey(refreshed, kid);
  }

  const fetched = await fetchJwks(jwksUrl);
  if (!fetched) {
    return null;
  }
  jwksCache.set(teamDomain, { keys: fetched, expiresAt: Date.now() + JWKS_CACHE_TTL_MS });
  return pickRsaKey(fetched, kid);
}

/**
 * Cloudflare Access の `Cf-Access-Jwt-Assertion` ヘッダを検証する任意有効化ミドルウェア
 * - CF_ACCESS_TEAM_DOMAIN と CF_ACCESS_AUD が両方未設定ならスキップ（ローカル / Tailscale 運用向け）
 * - 片方のみ設定されている場合は fail-closed（500）
 * - 両方設定されている場合は RS256 署名・iss・aud・exp・nbf を Web 標準 crypto.subtle で検証する
 */
export function cfAccessMiddleware() {
  return createMiddleware<{ Bindings: Bindings }>(async (c, next) => {
    const rawDomain = c.env?.CF_ACCESS_TEAM_DOMAIN?.trim() ?? '';
    const expectedAud = c.env?.CF_ACCESS_AUD?.trim() ?? '';

    if (!rawDomain && !expectedAud) {
      await next();
      return;
    }

    if (!rawDomain || !expectedAud) {
      return c.json(
        {
          error: 'Access configuration incomplete',
          message: 'CF_ACCESS_TEAM_DOMAIN と CF_ACCESS_AUD は両方設定するか、両方未設定にしてください',
        },
        500
      );
    }

    const teamDomain = normalizeTeamDomain(rawDomain);
    if (!teamDomain) {
      return c.json(
        {
          error: 'Access configuration incomplete',
          message: 'CF_ACCESS_TEAM_DOMAIN の形式が不正です',
        },
        500
      );
    }

    const token = c.req.header('Cf-Access-Jwt-Assertion')?.trim();
    if (!token) {
      return unauthorized(c);
    }

    const parts = token.split('.');
    if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
      return unauthorized(c);
    }

    let header: Record<string, unknown>;
    let payload: Record<string, unknown>;
    let signatureBytes: Uint8Array;
    try {
      header = decodeJwtJsonPart(parts[0]);
      payload = decodeJwtJsonPart(parts[1]);
      signatureBytes = decodeBase64UrlBytes(parts[2]);
    } catch {
      return unauthorized(c);
    }

    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length === 0) {
      return unauthorized(c);
    }

    const issuer = `https://${teamDomain}`;
    if (payload.iss !== issuer || !hasExpectedAudience(payload.aud, expectedAud)) {
      return unauthorized(c);
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return unauthorized(c);
    }
    if (nowSeconds >= payload.exp + CLOCK_SKEW_SECONDS) {
      return unauthorized(c);
    }
    if (payload.nbf !== undefined) {
      if (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf)) {
        return unauthorized(c);
      }
      if (nowSeconds + CLOCK_SKEW_SECONDS < payload.nbf) {
        return unauthorized(c);
      }
    }

    const jwksUrl = `${issuer}/cdn-cgi/access/certs`;
    const jwk = await findSigningKey(teamDomain, jwksUrl, header.kid);
    if (!jwk) {
      return unauthorized(c);
    }

    try {
      const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      const signingInput = textEncoder.encode(`${parts[0]}.${parts[1]}`);
      const isValid = await crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        cryptoKey,
        signatureBytes,
        signingInput
      );
      if (!isValid) {
        return unauthorized(c);
      }
    } catch {
      return unauthorized(c);
    }

    await next();
  });
}
