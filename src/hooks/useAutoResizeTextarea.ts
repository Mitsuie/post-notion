import { useLayoutEffect, type RefObject } from 'react';

/**
 * テキストエリアの内容量に応じて高さを自動調整するカスタムフック。
 * - 空文字時はスタイルをリセットし、rows 属性由来の初期高さへ戻す。
 * - maxHeight を超えた場合のみ overflowY を 'auto' にして内部スクロールを有効化する。
 * - JSDOM / happy-dom 等で scrollHeight === 0 の場合は高さが 0px に潰れないようガードする。
 */
export function useAutoResizeTextarea(
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  value: string,
  maxHeight = 260,
  isActive = true
): void {
  useLayoutEffect(() => {
    if (!isActive) return;
    const el = textareaRef.current;
    if (!el) return;

    if (value === '') {
      el.style.height = '';
      el.style.overflowY = 'hidden';
      return;
    }

    const prevHeight = el.style.height;
    el.style.height = 'auto';
    const { scrollHeight } = el;
    if (scrollHeight > 0) {
      const nextHeight = Math.min(scrollHeight, maxHeight);
      el.style.height = `${nextHeight}px`;
      el.style.overflowY = scrollHeight > maxHeight ? 'auto' : 'hidden';
    } else {
      el.style.height = prevHeight;
    }
  }, [textareaRef, value, maxHeight, isActive]);
}
