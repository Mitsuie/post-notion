import { CHILDREN_MAX } from './blocks.ts';

/** 投稿タイトルの最大文字数（コードポイント数） */
export const MAX_TITLE_LENGTH = 5_000;

/** 投稿本文の最大文字数（コードポイント数） */
export const MAX_BODY_LENGTH = 100_000;

/** 投稿本文の最大ブロック数（CHILDREN_MAX * 10 = 最大10リクエスト相当） */
export const MAX_BODY_BLOCKS = CHILDREN_MAX * 10;

/** コメントの最大文字数（コードポイント数） */
export const MAX_COMMENT_LENGTH = 10_000;

/** 投稿に指定できるタグ ID の最大件数 */
export const MAX_TAG_IDS = 50;

/**
 * サロゲートペア（絵文字など）を 1 文字として文字列のコードポイント数を返す
 */
export function countCodePoints(text: string): number {
  let count = 0;
  for (const _ of text) {
    count++;
  }
  return count;
}
