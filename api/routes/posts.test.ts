import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Client, RequestTimeoutError } from '@notionhq/client';
import { app } from '../app.ts';
import { NOTION_API_VERSION } from '../notion.ts';
import { invalidateSchemaCache } from '../utils/schema.ts';
import { NOTION_UNAVAILABLE_MESSAGE, TAG_LIMIT_HINT, CREATE_TIMEOUT_MESSAGE } from '../utils/errors.ts';
import { toRichText } from '../utils/richText.ts';
import {
  MAX_TITLE_LENGTH,
  MAX_BODY_LENGTH,
  MAX_BODY_BLOCKS,
  MAX_COMMENT_LENGTH,
  MAX_TAG_IDS,
  countCodePoints,
} from '../utils/limits.ts';

const ORIGIN = 'http://localhost';
const POSTS_DB = '0123456789abcdef0123456789abcdef';
const OTHER_DB = 'ffffffffffffffffffffffffffffffff';
const PAGE_ID = '11111111-2222-3333-4444-555555555555';
const POSTS_DS = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const ENV = { NOTION_API_KEY: 'k', NOTION_POSTS_DATABASE_ID: POSTS_DB, NOTION_TAGS_DATABASE_ID: '', NOTION_DAILY_REPORT_DATABASE_ID: '' };

function call(method: string, path: string, body?: string) {
  return app.request(
    `${ORIGIN}${path}`,
    { method, headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body },
    ENV
  );
}

// Notion SDK の通信を差し替える（実際の Notion には接続しない）
let notion: ReturnType<typeof vi.fn>;
let requestSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  notion = vi.fn();
  requestSpy = vi.spyOn(Client.prototype as any, 'request').mockImplementation(notion as any);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('投稿IDの検証', () => {
  it('不正な ID の本文・コメント取得は 400（Notion を呼ばない）', async () => {
    for (const path of ['/api/posts/bad-id/blocks', '/api/posts/bad-id/comments']) {
      const res = await app.request(`${ORIGIN}${path}`, {}, ENV);
      expect(res.status).toBe(400);
    }
    expect(notion).not.toHaveBeenCalled();
  });

  it('不正な ID の PATCH・コメント投稿は 400', async () => {
    expect((await call('PATCH', '/api/posts/..%2F..', '{"pinned":true}')).status).toBe(400);
    expect((await call('POST', '/api/posts/xyz/comments', '{"text":"a"}')).status).toBe(400);
    expect(notion).not.toHaveBeenCalled();
  });
});

describe('リクエスト本文の検証', () => {
  it('JSON として解析できない本文は 400', async () => {
    expect((await call('POST', '/api/posts', '{bad json')).status).toBe(400);
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, 'not json')).status).toBe(400);
    expect((await call('POST', `/api/posts/${PAGE_ID}/comments`, '[')).status).toBe(400);
    expect(notion).not.toHaveBeenCalled();
  });

  it('型が不正な値は 400', async () => {
    expect((await call('POST', '/api/posts', JSON.stringify({ title: 1 }))).status).toBe(400);
    expect((await call('POST', '/api/posts', JSON.stringify({ title: 'a', tagIds: ['../x'] }))).status).toBe(400);
    expect((await call('POST', '/api/posts', JSON.stringify({ title: 'a', pinned: 'yes' }))).status).toBe(400);
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ pinned: 'true' }))).status).toBe(400);
    expect((await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text: 'a', discussionId: 'x' }))).status).toBe(400);
    expect(notion).not.toHaveBeenCalled();
  });
});

describe('Posts DB への所属確認', () => {
  it('他の DB のページは PATCH・コメント投稿とも 404 で、更新しない', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID, parent: { database_id: OTHER_DB } };
      throw new Error(`unexpected ${method} ${path}`);
    });
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ pinned: true }))).status).toBe(404);
    expect((await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text: 'hi' }))).status).toBe(404);
    expect(notion.mock.calls.every(([args]: any) => args.method === 'get')).toBe(true);
  });

  it('Posts DB のページへのコメントは、取得済みのページを使い回して pages.retrieve を1回にする', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`)
        return { id: PAGE_ID, parent: { database_id: '01234567-89ab-cdef-0123-456789abcdef' }, properties: { コメント数: { type: 'number', number: 2 } } };
      if (method === 'post' && path === 'comments') return { id: 'c1', discussion_id: 'd1', rich_text: [{ plain_text: 'hi' }] };
      if (method === 'patch' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID };
      throw new Error(`unexpected ${method} ${path}`);
    });
    const res = await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text: 'hi' }));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ commentsCount: 3 });
    expect(notion.mock.calls.filter(([args]: any) => args.method === 'get')).toHaveLength(1);
  });
});

describe('コメントのインライン装飾', () => {
  // Notion API の応答と同じく plain_text・href を付ける
  const toNotionResponse = (richText: any[]) =>
    richText.map((t) => ({ ...t, plain_text: t.text.content, href: t.text.link?.url ?? null }));

  // コメントを送り、comments.create に渡した rich_text を返す（Notion の応答は送った rich_text をそのまま返す）
  async function postComment(text: string) {
    notion.mockImplementation(async ({ path, method, body }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID, parent: { database_id: POSTS_DB }, properties: {} };
      if (method === 'post' && path === 'comments') return { id: 'c1', discussion_id: 'd1', rich_text: toNotionResponse(body.rich_text) };
      throw new Error(`unexpected ${method} ${path}`);
    });
    const res = await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text }));
    expect(res.status).toBe(201);
    lastResponse = await res.json();
    return notion.mock.calls.find(([args]: any) => args.path === 'comments')![0].body.rich_text;
  }
  let lastResponse: any;

  it('太字・リンクを Notion の装飾に変換して送る', async () => {
    const richText = await postComment('**太字** と [リンク](https://example.com)');
    expect(richText).toEqual([
      { type: 'text', text: { content: '太字' }, annotations: { bold: true } },
      { type: 'text', text: { content: ' と ' } },
      { type: 'text', text: { content: 'リンク', link: { url: 'https://example.com' } } },
    ]);
  });

  it('複数行のコメントは改行を保つ', async () => {
    const richText = await postComment('1行目 **太字**\n2行目 `code`\n\n4行目');
    expect(richText.map((t: any) => t.text.content).join('')).toBe('1行目 太字\n2行目 code\n\n4行目');
    expect(richText.filter((t: any) => t.annotations).map((t: any) => t.annotations)).toEqual([{ bold: true }, { code: true }]);
  });

  it('装飾が 100 要素を超える場合は、装飾なしの全文を送る', async () => {
    const text = Array.from({ length: 80 }, (_, i) => `**b${i}**`).join(' ');
    const richText = await postComment(text);
    expect(richText).toEqual(toRichText(text).richText);
    expect(richText.map((t: any) => t.text.content).join('')).toBe(text);
    expect(lastResponse.comment.text).toBe(text);
  });

  it('投稿の応答の text は、Notion 上の装飾を Markdown 記法に戻して返す', async () => {
    const text = '1行目 **太字** と [リンク](https://example.com)\n2行目 `code` ~~取消~~ *斜体*';
    await postComment(text);
    expect(lastResponse.comment.text).toBe(text);
  });

  // comments.create が errors の順に失敗する（足りなくなったら成功する）偽クライアント
  function mockCreateFailures(errors: unknown[]) {
    const queue = [...errors];
    notion.mockImplementation(async ({ path, method, body }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID, parent: { database_id: POSTS_DB }, properties: {} };
      if (method === 'post' && path === 'comments') {
        if (queue.length) throw queue.shift();
        return { id: 'c1', discussion_id: 'd1', rich_text: toNotionResponse(body.rich_text) };
      }
      throw new Error(`unexpected ${method} ${path}`);
    });
  }
  const createCalls = () => notion.mock.calls.filter(([args]: any) => args.method === 'post' && args.path === 'comments');
  const validationError = () => Object.assign(new Error('body.rich_text[0].text.link.url should be a valid URL'), { code: 'validation_error' });

  it('装飾付きの送信が validation_error なら、装飾なしで 1 回だけ送り直す', async () => {
    const text = `**太字** と [リンク](https://example.com/${'a'.repeat(2100)})`;
    mockCreateFailures([validationError()]);
    const res = await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text }));
    expect(res.status).toBe(201);
    expect(createCalls()).toHaveLength(2);
    expect(createCalls()[1][0].body.rich_text).toEqual(toRichText(text).richText);
    expect(createCalls()[1][0].body.parent).toEqual({ page_id: PAGE_ID });
    expect(((await res.json()) as any).comment.text).toBe(text);
  });

  it('送り直しも失敗したら従来どおりエラーを返す', async () => {
    mockCreateFailures([validationError(), validationError()]);
    const res = await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text: '**太字**' }));
    expect(res.status).toBe(500);
    expect(createCalls()).toHaveLength(2);
  });

  it('validation_error 以外のエラーや、装飾のないコメントでは送り直さない', async () => {
    mockCreateFailures([Object.assign(new Error('rate limited'), { code: 'rate_limited' })]);
    expect((await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text: '**太字**' }))).status).toBe(503);
    expect(createCalls()).toHaveLength(1);

    notion.mockClear();
    mockCreateFailures([validationError()]);
    expect((await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text: '装飾なし' }))).status).toBe(500);
    expect(createCalls()).toHaveLength(1);
  });

  it('コメント一覧の text は、Notion 上の装飾を Markdown 記法に戻して返す', async () => {
    const plain = { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default' };
    const richText = [
      { type: 'text', text: { content: '太字', link: null }, annotations: { ...plain, bold: true }, plain_text: '太字', href: null },
      { type: 'text', text: { content: ' と ', link: null }, annotations: plain, plain_text: ' と ', href: null },
      { type: 'text', text: { content: 'リンク', link: { url: 'https://example.com' } }, annotations: plain, plain_text: 'リンク', href: 'https://example.com' },
    ];
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID, parent: { database_id: POSTS_DB }, properties: {} };
      if (method === 'get' && path === 'comments')
        return { results: [{ id: 'c1', discussion_id: 'd1', rich_text: richText, created_time: '2026-10-28T00:00:00.000Z' }], has_more: false, next_cursor: null };
      throw new Error(`unexpected ${method} ${path}`);
    });
    const res = await app.request(`${ORIGIN}/api/posts/${PAGE_ID}/comments`, {}, ENV);
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).comments[0].text).toBe('**太字** と [リンク](https://example.com)');
  });
});

describe('本文・コメント一覧の取得（Posts DB への所属確認・全件取得）', () => {
  const ownPage = { id: PAGE_ID, parent: { database_id: POSTS_DB }, url: 'https://www.notion.so/own', properties: { コメント数: { type: 'number', number: 0 } } };
  const comment = (i: number) => ({ id: `c${i}`, discussion_id: 'd1', rich_text: [{ plain_text: `t${i}` }], created_time: '2026-10-28T00:00:00.000Z' });
  const calls = (method: string, path: string) => notion.mock.calls.filter(([args]: any) => args.method === method && args.path === path);

  // total 件のコメントを 100 件ずつ返す（Infinity なら has_more を返し続ける）
  function mockComments(total: number, storedCount = 0) {
    notion.mockImplementation(async ({ path, method, query }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`)
        return { ...ownPage, properties: { コメント数: { type: 'number', number: storedCount } } };
      if (method === 'get' && path === 'comments') {
        const start = Number(query.start_cursor ?? 0);
        const end = Math.min(start + 100, total);
        const results = Array.from({ length: end - start }, (_, i) => comment(start + i));
        return { results, has_more: end < total, next_cursor: end < total ? String(end) : null };
      }
      if (method === 'patch' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID };
      throw new Error(`unexpected ${method} ${path}`);
    });
  }

  it('他の DB のページは本文・コメント一覧とも 404 で、更新しない', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return { ...ownPage, parent: { database_id: OTHER_DB } };
      throw new Error(`unexpected ${method} ${path}`);
    });
    expect((await app.request(`${ORIGIN}/api/posts/${PAGE_ID}/blocks`, {}, ENV)).status).toBe(404);
    expect((await app.request(`${ORIGIN}/api/posts/${PAGE_ID}/comments`, {}, ENV)).status).toBe(404);
    expect(notion.mock.calls.every(([args]: any) => args.method === 'get' && args.path === `pages/${PAGE_ID}`)).toBe(true);
  });

  it('本文の取得は pages.retrieve を1回だけ呼び、ページの url を返す', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return ownPage;
      if (method === 'get' && path === `blocks/${PAGE_ID}/children`) return { results: [], has_more: false, next_cursor: null };
      throw new Error(`unexpected ${method} ${path}`);
    });
    const res = await app.request(`${ORIGIN}/api/posts/${PAGE_ID}/blocks`, {}, ENV);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ url: ownPage.url });
    expect(calls('get', `pages/${PAGE_ID}`)).toHaveLength(1);
  });

  it('コメント 100 件以下では pages.retrieve と comments.list を1回ずつ呼び、件数が一致すれば更新しない', async () => {
    mockComments(2, 2);
    const res = await app.request(`${ORIGIN}/api/posts/${PAGE_ID}/comments`, {}, ENV);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ commentsCount: 2 });
    expect(calls('get', `pages/${PAGE_ID}`)).toHaveLength(1);
    expect(calls('get', 'comments')).toHaveLength(1);
    expect(notion).toHaveBeenCalledTimes(2);
  });

  it('コメントが 150 件（2 ページ）あれば 150 件を返し、件数を 150 で同期する', async () => {
    mockComments(150, 100);
    const res = await app.request(`${ORIGIN}/api/posts/${PAGE_ID}/comments`, {}, ENV);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { comments: unknown[]; commentsCount: number };
    expect(body.comments).toHaveLength(150);
    expect(body.commentsCount).toBe(150);
    expect(calls('get', 'comments').map(([args]: any) => args.query.start_cursor)).toEqual([undefined, '100']);
    expect(calls('get', `pages/${PAGE_ID}`)).toHaveLength(1);
    const update = calls('patch', `pages/${PAGE_ID}`);
    expect(update).toHaveLength(1);
    expect(update[0][0].body).toEqual({ properties: { コメント数: { number: 150 } } });
  });

  it('上限（10 ページ）で打ち切った場合は件数を同期せず、commentsCount を返さない', async () => {
    mockComments(Infinity);
    const res = await app.request(`${ORIGIN}/api/posts/${PAGE_ID}/comments`, {}, ENV);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { comments: unknown[]; commentsCount?: number };
    expect(body.comments).toHaveLength(1000);
    expect(body.commentsCount).toBeUndefined();
    expect(calls('get', 'comments')).toHaveLength(10);
    expect(calls('patch', `pages/${PAGE_ID}`)).toHaveLength(0);
  });
});

describe('エラーメッセージの定型化', () => {
  it('Notion の生のエラーメッセージをクライアントに返さない', async () => {
    notion.mockRejectedValue(Object.assign(new Error('SECRET internal detail'), { code: 'invalid_request' }));
    const res = await app.request(`${ORIGIN}/api/posts`, {}, ENV);
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).not.toContain('SECRET');
    expect(JSON.parse(body).message).toBe('投稿一覧の取得に失敗しました');
  });

  it('Notion の一時障害は 503 で再試行を促し、生のメッセージを返さない', async () => {
    notion.mockRejectedValue(Object.assign(new Error('SECRET internal detail'), { code: 'internal_server_error' }));
    const res = await app.request(`${ORIGIN}/api/posts`, {}, ENV);
    expect(res.status).toBe(503);
    const body = await res.text();
    expect(body).not.toContain('SECRET');
    expect(JSON.parse(body).message).toBe(NOTION_UNAVAILABLE_MESSAGE);
  });

  it('投稿作成のタイムアウトは 503 で作成済みの可能性を案内する', async () => {
    for (const error of [new RequestTimeoutError(), Object.assign(new Error('timeout'), { code: 'gateway_timeout' })]) {
      notion.mockImplementation(async ({ path, method }: any) => {
        if (method === 'get' && path === `databases/${POSTS_DB}`) return { data_sources: [{ id: POSTS_DS }] };
        if (method === 'get' && path === `data_sources/${POSTS_DS}`) return { properties: { Name: { type: 'title' }, タグ: { type: 'relation' } } };
        if (path === 'pages') throw error;
        throw new Error('unexpected');
      });
      const res = await call('POST', '/api/posts', JSON.stringify({ title: 'a', linkDailyReport: false }));
      expect(res.status).toBe(503);
      expect(((await res.json()) as { message: string }).message).toBe(CREATE_TIMEOUT_MESSAGE);
    }
  });

  it('投稿一覧のタイムアウトは従来の一時障害の文言', async () => {
    for (const error of [new RequestTimeoutError(), Object.assign(new Error('timeout'), { code: 'gateway_timeout' })]) {
      notion.mockRejectedValue(error);
      const res = await app.request(`${ORIGIN}/api/posts`, {}, ENV);
      expect(res.status).toBe(503);
      expect(((await res.json()) as { message: string }).message).toBe(NOTION_UNAVAILABLE_MESSAGE);
    }
  });

  it('タグ1件制限の超過は 400 と案内メッセージ', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `databases/${POSTS_DB}`) return { data_sources: [{ id: POSTS_DS }] };
      if (method === 'get' && path === `data_sources/${POSTS_DS}`) return { properties: { Name: { type: 'title' }, タグ: { type: 'relation' } } };
      if (path === 'pages') throw Object.assign(new Error('Relation property has a limit of 1, but 2 values were provided.'), { code: 'validation_error' });
      throw new Error('unexpected');
    });
    const tags = ['0123456789abcdef0123456789abcd01', '0123456789abcdef0123456789abcd02'];
    const res = await call('POST', '/api/posts', JSON.stringify({ title: 'a', tagIds: tags, linkDailyReport: false }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { message: string }).message).toContain('1件に制限');
  });

  it('limit を含まない validation_error でもタグを2件以上送っていればタグ1件の補足を付ける', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `databases/${POSTS_DB}`) return { data_sources: [{ id: POSTS_DS }] };
      if (method === 'get' && path === `data_sources/${POSTS_DS}`) return { properties: { Name: { type: 'title' }, タグ: { type: 'relation' } } };
      if (path === 'pages') throw Object.assign(new Error('Relation property accepts only one value.'), { code: 'validation_error' });
      throw new Error('unexpected');
    });
    const tags = ['0123456789abcdef0123456789abcd01', '0123456789abcdef0123456789abcd02'];
    const res = await call('POST', '/api/posts', JSON.stringify({ title: 'a', tagIds: tags, linkDailyReport: false }));
    expect(res.status).toBe(500);
    expect(((await res.json()) as { message: string }).message).toBe(`投稿の作成に失敗しました。${TAG_LIMIT_HINT}`);
  });
});

describe('投稿のアーカイブ', () => {
  const ownPage = { id: PAGE_ID, parent: { database_id: POSTS_DB }, properties: {} };

  it('archived: true で Posts DB のページをゴミ箱移動（in_trash: true）する', async () => {
    requestSpy.mockRestore();
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'GET' && url.endsWith(`/v1/pages/${PAGE_ID}`)) {
        return new Response(JSON.stringify(ownPage), { status: 200 });
      }
      if (method === 'PATCH' && url.endsWith(`/v1/pages/${PAGE_ID}`)) {
        return new Response(JSON.stringify({ id: PAGE_ID }), { status: 200 });
      }
      throw new Error(`unexpected ${method} ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ archived: true }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, archived: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.headers).toMatchObject({ 'Notion-Version': NOTION_API_VERSION });
    }
    const patchCall = fetchMock.mock.calls.find(([, init]) => (init?.method ?? 'GET').toUpperCase() === 'PATCH');
    expect(patchCall).toBeDefined();
    const updateBody = JSON.parse(String(patchCall![1]?.body)) as Record<string, unknown>;
    expect(updateBody).toEqual({ in_trash: true });
    expect(updateBody).not.toHaveProperty('archived');
  });

  it('他の DB のページはアーカイブしない（404）', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return { ...ownPage, parent: { database_id: OTHER_DB } };
      throw new Error(`unexpected ${method} ${path}`);
    });
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ archived: true }))).status).toBe(404);
    expect(notion.mock.calls.some(([args]: any) => args.method === 'patch')).toBe(false);
  });

  it('archived が真偽値でない・更新内容がない場合は 400', async () => {
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ archived: 'yes' }))).status).toBe(400);
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ archived: false }))).status).toBe(400);
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({}))).status).toBe(400);
    expect(notion).not.toHaveBeenCalled();
  });
});

describe('タイトルの変更', () => {
  const ownPage = { id: PAGE_ID, parent: { database_id: POSTS_DB }, properties: {} };
  function mockUpdate() {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return ownPage;
      if (method === 'get' && path === `databases/${POSTS_DB}`) return { data_sources: [{ id: POSTS_DS }] };
      if (method === 'get' && path === `data_sources/${POSTS_DS}`) return { properties: { Name: { type: 'title' } } };
      if (method === 'patch' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID };
      throw new Error(`unexpected ${method} ${path}`);
    });
  }

  it('改行をスペースに置換し、2,000 文字ごとに分割して保存する', async () => {
    mockUpdate();
    const title = `一行目\n${'あ'.repeat(2500)}`;
    const res = await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ title }));
    expect(res.status).toBe(200);
    const update = notion.mock.calls.find(([args]: any) => args.method === 'patch')![0];
    const items = update.body.properties.Name.title.map((t: any) => t.text.content);
    expect(items.join('')).toBe(`一行目 ${'あ'.repeat(2500)}`);
    expect(items.map((t: string) => t.length)).toEqual([2000, 504]);
  });

  it('空のタイトル（空白・改行のみを含む）は 400', async () => {
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ title: ' \n ' }))).status).toBe(400);
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ title: 1 }))).status).toBe(400);
    expect(notion).not.toHaveBeenCalled();
  });
});

describe('データソース API（Notion API 2025-09-03）', () => {
  beforeEach(() => invalidateSchemaCache());

  it('投稿一覧は Posts DB のデータソースに問い合わせる', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `databases/${POSTS_DB}`) return { data_sources: [{ id: POSTS_DS }] };
      if (method === 'post' && path === `data_sources/${POSTS_DS}/query`) return { results: [], next_cursor: null, has_more: false };
      throw new Error(`unexpected ${method} ${path}`);
    });
    const res = await app.request(`${ORIGIN}/api/posts`, {}, ENV);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ posts: [], hasMore: false });
  });

  it('投稿の作成は parent にデータソース ID を指定する', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `databases/${POSTS_DB}`) return { data_sources: [{ id: POSTS_DS }] };
      if (method === 'get' && path === `data_sources/${POSTS_DS}`) return { properties: { Name: { type: 'title' } } };
      if (method === 'post' && path === 'pages') return { id: PAGE_ID, created_time: '2026-10-17T00:00:00.000Z', url: 'x', properties: {} };
      throw new Error(`unexpected ${method} ${path}`);
    });
    const res = await call('POST', '/api/posts', JSON.stringify({ title: 'a', linkDailyReport: false }));
    expect(res.status).toBe(200);
    const create = notion.mock.calls.find(([args]: any) => args.path === 'pages')![0];
    expect(create.body.parent).toEqual({ data_source_id: POSTS_DS });
  });

  it('v5 の応答（parent.type が data_source_id）でも Posts DB の所属を確認できる', async () => {
    const v5Parent = { type: 'data_source_id', data_source_id: POSTS_DS, database_id: '01234567-89ab-cdef-0123-456789abcdef' };
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID, parent: v5Parent, properties: {} };
      if (method === 'patch' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID };
      throw new Error(`unexpected ${method} ${path}`);
    });
    expect((await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ archived: true }))).status).toBe(200);
  });
});

describe('入力サイズおよびブロック数の上限バリデーション', () => {
  beforeEach(() => invalidateSchemaCache());

  function mockCreatePostSuccess() {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `databases/${POSTS_DB}`) return { data_sources: [{ id: POSTS_DS }] };
      if (method === 'get' && path === `data_sources/${POSTS_DS}`) return { properties: { Name: { type: 'title' }, タグ: { type: 'relation' } } };
      if (method === 'post' && path === 'pages') return { id: PAGE_ID };
      if (method === 'patch' && path.startsWith('blocks/')) return { results: [] };
      throw new Error(`unexpected ${method} ${path}`);
    });
  }

  function mockUpdateTitleSuccess() {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID, parent: { database_id: POSTS_DB }, properties: {} };
      if (method === 'get' && path === `databases/${POSTS_DB}`) return { data_sources: [{ id: POSTS_DS }] };
      if (method === 'get' && path === `data_sources/${POSTS_DS}`) return { properties: { Name: { type: 'title' } } };
      if (method === 'patch' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID };
      throw new Error(`unexpected ${method} ${path}`);
    });
  }

  function mockCreateCommentSuccess() {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `pages/${PAGE_ID}`) return { id: PAGE_ID, parent: { database_id: POSTS_DB }, properties: {} };
      if (method === 'post' && path === 'comments') return { id: 'c1', discussion_id: 'd1', rich_text: [{ plain_text: 'ok' }] };
      throw new Error(`unexpected ${method} ${path}`);
    });
  }

  it('countCodePoints はサロゲートペア（絵文字）を 1 文字として数える', () => {
    expect(countCodePoints('😀a𠮷')).toBe(3);
  });

  it('POST /api/posts: タイトル上限ちょうどは通過し（絵文字含む）、上限 + 1 で Notion API を呼ばず 400', async () => {
    mockCreatePostSuccess();
    const exactTitle = '😀'.repeat(MAX_TITLE_LENGTH);
    const okRes = await call('POST', '/api/posts', JSON.stringify({ title: exactTitle, linkDailyReport: false }));
    expect(okRes.status).toBe(200);
    expect(notion).toHaveBeenCalled();

    notion.mockClear();
    const overRes = await call('POST', '/api/posts', JSON.stringify({ title: `${exactTitle}a`, linkDailyReport: false }));
    expect(overRes.status).toBe(400);
    expect(await overRes.json()).toMatchObject({ error: 'Title too long' });
    expect(notion).not.toHaveBeenCalled();
  });

  it('PATCH /api/posts/:id: タイトル上限ちょうどは通過し、上限 + 1 で Notion API を呼ばず 400', async () => {
    mockUpdateTitleSuccess();
    const exactTitle = 'a'.repeat(MAX_TITLE_LENGTH);
    const okRes = await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ title: exactTitle }));
    expect(okRes.status).toBe(200);
    expect(notion).toHaveBeenCalled();

    notion.mockClear();
    const overRes = await call('PATCH', `/api/posts/${PAGE_ID}`, JSON.stringify({ title: `${exactTitle}a` }));
    expect(overRes.status).toBe(400);
    expect(await overRes.json()).toMatchObject({ error: 'Title too long' });
    expect(notion).not.toHaveBeenCalled();
  });

  it('POST /api/posts: タグ件数上限ちょうどは通過し、上限 + 1 で Notion API を呼ばず 400', async () => {
    mockCreatePostSuccess();
    const makeTagId = (i: number) => i.toString(16).padStart(32, '0');
    const exactTags = Array.from({ length: MAX_TAG_IDS }, (_, i) => makeTagId(i));
    const okRes = await call('POST', '/api/posts', JSON.stringify({ title: 'a', tagIds: exactTags, linkDailyReport: false }));
    expect(okRes.status).toBe(200);
    expect(notion).toHaveBeenCalled();

    notion.mockClear();
    const overTags = [...exactTags, makeTagId(MAX_TAG_IDS)];
    const overRes = await call('POST', '/api/posts', JSON.stringify({ title: 'a', tagIds: overTags, linkDailyReport: false }));
    expect(overRes.status).toBe(400);
    expect(await overRes.json()).toMatchObject({ error: 'Too many tags' });
    expect(notion).not.toHaveBeenCalled();
  });

  it('POST /api/posts: 本文文字数上限ちょうどは通過し、上限 + 1 で Notion API を呼ばず 400', async () => {
    mockCreatePostSuccess();
    const exactBody = 'あ'.repeat(MAX_BODY_LENGTH);
    const okRes = await call('POST', '/api/posts', JSON.stringify({ title: 'a', body: exactBody, linkDailyReport: false }));
    expect(okRes.status).toBe(200);
    expect(notion).toHaveBeenCalled();

    notion.mockClear();
    const overRes = await call('POST', '/api/posts', JSON.stringify({ title: 'a', body: `${exactBody}あ`, linkDailyReport: false }));
    expect(overRes.status).toBe(400);
    expect(await overRes.json()).toMatchObject({ error: 'Body too long' });
    expect(notion).not.toHaveBeenCalled();
  });

  it('POST /api/posts: 本文ブロック数上限（1,000件）は通過し、1,001件で Notion API を呼ばず 400', async () => {
    mockCreatePostSuccess();
    const makeList = (count: number) => Array.from({ length: count }, (_, i) => `- item ${i}`).join('\n');
    const okRes = await call('POST', '/api/posts', JSON.stringify({ title: 'a', body: makeList(MAX_BODY_BLOCKS), linkDailyReport: false }));
    expect(okRes.status).toBe(200);
    expect(notion).toHaveBeenCalled();

    notion.mockClear();
    const overRes = await call('POST', '/api/posts', JSON.stringify({ title: 'a', body: makeList(MAX_BODY_BLOCKS + 1), linkDailyReport: false }));
    expect(overRes.status).toBe(400);
    expect(await overRes.json()).toMatchObject({ error: 'Body too large' });
    expect(notion).not.toHaveBeenCalled();
  });

  it('POST /api/posts/:id/comments: コメント文字数上限ちょうどは通過し、上限 + 1 で Notion API を呼ばず 400', async () => {
    mockCreateCommentSuccess();
    const exactComment = '😀'.repeat(MAX_COMMENT_LENGTH);
    const okRes = await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text: exactComment }));
    expect(okRes.status).toBe(201);
    expect(notion).toHaveBeenCalled();

    notion.mockClear();
    const overRes = await call('POST', `/api/posts/${PAGE_ID}/comments`, JSON.stringify({ text: `${exactComment}a` }));
    expect(overRes.status).toBe(400);
    expect(await overRes.json()).toMatchObject({ error: 'Comment too long' });
    expect(notion).not.toHaveBeenCalled();
  });
});

describe('固定優先 ON 時の作成日フィルター除外（GET /api/posts）', () => {
  beforeEach(() => invalidateSchemaCache());

  it('pin=1 で from・to・q を指定すると、1 回の dataSources.query で作成日条件のみピン留めと OR 結合し、キーワード条件は AND で渡す', async () => {
    notion.mockImplementation(async ({ path, method }: any) => {
      if (method === 'get' && path === `databases/${POSTS_DB}`) return { data_sources: [{ id: POSTS_DS }] };
      if (method === 'get' && path === `data_sources/${POSTS_DS}`) {
        return {
          properties: {
            タイトル: { type: 'title' },
            ピン留め: { type: 'checkbox' },
          },
        };
      }
      if (method === 'post' && path === `data_sources/${POSTS_DS}/query`) {
        return { results: [], next_cursor: null, has_more: false };
      }
      throw new Error(`unexpected ${method} ${path}`);
    });

    const from = '2026-11-26T00:00:00.000Z';
    const to = '2026-12-26T23:59:59.999Z';
    const query = new URLSearchParams({ pin: '1', from, to, q: '仕様書' }).toString();
    const res = await app.request(`${ORIGIN}/api/posts?${query}`, {}, ENV);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ posts: [], nextCursor: null, hasMore: false });

    const queryCalls = notion.mock.calls.filter(
      ([args]: any) => args.method === 'post' && args.path === `data_sources/${POSTS_DS}/query`
    );
    expect(queryCalls).toHaveLength(1);
    expect(queryCalls[0][0].body).toEqual({
      filter: {
        and: [
          {
            or: [
              { property: 'ピン留め', checkbox: { equals: true } },
              { timestamp: 'created_time', created_time: { on_or_after: from } },
            ],
          },
          {
            or: [
              { property: 'ピン留め', checkbox: { equals: true } },
              { timestamp: 'created_time', created_time: { on_or_before: to } },
            ],
          },
          { property: 'タイトル', title: { contains: '仕様書' } },
        ],
      },
      sorts: [
        { property: 'ピン留め', direction: 'descending' },
        { timestamp: 'created_time', direction: 'descending' },
      ],
      page_size: 50,
    });
  });
});
