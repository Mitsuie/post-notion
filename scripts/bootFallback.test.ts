import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../src/utils/storageKeys.ts';
import { extractInlineScripts } from './csp.ts';

function readIndexHtml(): string {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  return fs.readFileSync(path.resolve(dir, '../index.html'), 'utf-8');
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface BootSandbox {
  window: BootSandbox;
  location: {
    href: string;
    reload: ReturnType<typeof vi.fn>;
  };
  document: {
    getElementById: (id: string) => null;
  };
  localStorage: {
    removeItem: (key: string) => void;
  };
  navigator: {
    serviceWorker?: {
      getRegistrations: () => Promise<Array<{ unregister: () => Promise<boolean> }>>;
    };
  };
  caches?: {
    keys: () => Promise<string[]>;
    delete: (name: string) => Promise<boolean>;
  };
  addEventListener: ReturnType<typeof vi.fn>;
  setTimeout: () => number;
  URL: typeof URL;
  Date: DateConstructor;
  Promise: PromiseConstructor;
  reauthAndReload?: () => void;
  clearCacheAndReload?: () => Promise<void>;
}

function loadBootScript(overrides: Partial<BootSandbox> = {}): BootSandbox {
  const html = readIndexHtml();
  const scripts = extractInlineScripts(html);
  const bootScript = scripts[1];
  if (!bootScript) {
    throw new Error('index.html から起動監視スクリプトを取得できませんでした');
  }

  const sandbox = {
    location: {
      href: 'https://example.com/',
      reload: vi.fn(),
    },
    document: {
      getElementById: () => null,
    },
    localStorage: {
      removeItem: vi.fn(),
    },
    navigator: {},
    addEventListener: vi.fn(),
    setTimeout: () => 0,
    URL,
    Date,
    Promise,
    ...overrides,
  } as BootSandbox;
  sandbox.window = sandbox;

  vm.runInNewContext(bootScript, sandbox);
  return sandbox;
}

describe('index.html 起動監視スクリプト (BUG-04)', () => {
  it('非標準の location.reload(true) を含まず、永続キャッシュキーが storage.ts と一致する', () => {
    const html = readIndexHtml();
    const scripts = extractInlineScripts(html);
    expect(scripts).toHaveLength(2);
    expect(html).not.toMatch(/reload\s*\(\s*true\s*\)/);
    expect(scripts[1]).toContain(STORAGE_KEYS.queryCache);
  });

  it('reauthAndReload は引数なしで window.location.reload() を呼ぶ', () => {
    const sandbox = loadBootScript();
    sandbox.reauthAndReload?.();
    expect(sandbox.location.reload).toHaveBeenCalledTimes(1);
    expect(sandbox.location.reload).toHaveBeenCalledWith();
  });

  it('clearCacheAndReload は永続キャッシュ削除後、SW 解除と CacheStorage 削除の完了を待ってから _reload 付きで遷移する', async () => {
    const unregister1 = createDeferred<boolean>();
    const unregister2 = createDeferred<boolean>();
    const cacheDelete1 = createDeferred<boolean>();
    const cacheDelete2 = createDeferred<boolean>();
    const removeItem = vi.fn();
    const unregisterSpy1 = vi.fn(() => unregister1.promise);
    const unregisterSpy2 = vi.fn(() => unregister2.promise);
    const cacheDeleteSpy = vi.fn((name: string) =>
      name === 'cache-v1' ? cacheDelete1.promise : cacheDelete2.promise,
    );

    const sandbox = loadBootScript({
      location: {
        href: 'https://example.com/?tab=all',
        reload: vi.fn(),
      },
      localStorage: { removeItem },
      navigator: {
        serviceWorker: {
          getRegistrations: vi.fn(async () => [
            { unregister: unregisterSpy1 },
            { unregister: unregisterSpy2 },
          ]),
        },
      },
      caches: {
        keys: vi.fn(async () => ['cache-v1', 'cache-v2']),
        delete: cacheDeleteSpy,
      },
    });

    const reloadPromise = sandbox.clearCacheAndReload?.();
    expect(removeItem).toHaveBeenCalledWith(STORAGE_KEYS.queryCache);

    // マイクロタスクを少し進めても、SW と CacheStorage の片方が未完了の間は遷移しない
    await Promise.resolve();
    await Promise.resolve();
    expect(unregisterSpy1).toHaveBeenCalledTimes(1);
    expect(unregisterSpy2).toHaveBeenCalledTimes(1);
    expect(cacheDeleteSpy).toHaveBeenCalledWith('cache-v1');
    expect(cacheDeleteSpy).toHaveBeenCalledWith('cache-v2');
    expect(sandbox.location.href).toBe('https://example.com/?tab=all');

    unregister1.resolve(true);
    unregister2.resolve(true);
    await Promise.resolve();
    expect(sandbox.location.href).toBe('https://example.com/?tab=all');

    cacheDelete1.resolve(true);
    cacheDelete2.resolve(true);
    await reloadPromise;

    const redirected = new URL(sandbox.location.href);
    expect(redirected.origin).toBe('https://example.com');
    expect(redirected.searchParams.get('tab')).toBe('all');
    expect(redirected.searchParams.get('_reload')).toMatch(/^\d+$/);
    expect(sandbox.location.reload).not.toHaveBeenCalled();
  });

  it('localStorage / SW / CacheStorage がエラーになっても _reload 付きで遷移する', async () => {
    const sandbox = loadBootScript({
      localStorage: {
        removeItem: vi.fn(() => {
          throw new Error('storage disabled');
        }),
      },
      navigator: {
        serviceWorker: {
          getRegistrations: vi.fn(async () => {
            throw new Error('sw error');
          }),
        },
      },
      caches: {
        keys: vi.fn(async () => ['cache-v1']),
        delete: vi.fn(async () => {
          throw new Error('cache delete error');
        }),
      },
    });

    await sandbox.clearCacheAndReload?.();

    const redirected = new URL(sandbox.location.href);
    expect(redirected.searchParams.get('_reload')).toMatch(/^\d+$/);
    expect(sandbox.location.reload).not.toHaveBeenCalled();
  });

  it('serviceWorker や caches が未対応の環境でも _reload 付きで遷移する', async () => {
    const sandbox = loadBootScript({
      navigator: {},
    });

    await sandbox.clearCacheAndReload?.();

    const redirected = new URL(sandbox.location.href);
    expect(redirected.searchParams.get('_reload')).toMatch(/^\d+$/);
  });

  it('URL の構築に失敗した場合は window.location.reload() にフォールバックする', async () => {
    const reloadSpy = vi.fn();
    const sandbox = loadBootScript({
      location: {
        href: 'not-a-valid-url',
        reload: reloadSpy,
      },
    });

    await sandbox.clearCacheAndReload?.();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(reloadSpy).toHaveBeenCalledWith();
  });
});
