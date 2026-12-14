// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Edit2, ExternalLink, Trash2 } from 'lucide-react';
import { PostActionsMenu, type PostActionsMenuItem } from './PostActionsMenu';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createItems(): {
  items: PostActionsMenuItem[];
  onEdit: ReturnType<typeof vi.fn>;
  onOpen: ReturnType<typeof vi.fn>;
  onDelete: ReturnType<typeof vi.fn>;
} {
  const onEdit = vi.fn();
  const onOpen = vi.fn();
  const onDelete = vi.fn();

  return {
    onEdit,
    onOpen,
    onDelete,
    items: [
      { label: 'タイトルを編集', icon: Edit2, onSelect: onEdit },
      { label: 'Notionで開く', icon: ExternalLink, onSelect: onOpen },
      { label: '削除', icon: Trash2, onSelect: onDelete, danger: true },
    ],
  };
}

describe('PostActionsMenu キーボード操作とメニュー開閉', () => {
  it('トリガー押下でメニューが開き、先頭項目にフォーカスする', () => {
    const { items } = createItems();
    render(<PostActionsMenu items={items} />);

    const trigger = screen.getByRole('button', { name: 'その他の操作' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getByRole('menu');
    expect(menu).toBeTruthy();

    const menuItems = screen.getAllByRole('menuitem');
    expect(menuItems).toHaveLength(3);
    expect(document.activeElement).toBe(menuItems[0]);
  });

  it('ArrowDown / ArrowUp（循環）・Home / End でメニュー項目間のフォーカスが移動する', () => {
    const { items } = createItems();
    render(<PostActionsMenu items={items} />);

    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    const menuItems = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(menuItems[0]);

    // ArrowDown で次へ、末尾からは先頭へ循環
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(menuItems[1]);

    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(menuItems[2]);

    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(menuItems[0]);

    // ArrowUp で前へ、先頭からは末尾へ循環
    fireEvent.keyDown(document, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(menuItems[2]);

    fireEvent.keyDown(document, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(menuItems[1]);

    // End で末尾、Home で先頭へ移動
    fireEvent.keyDown(document, { key: 'End' });
    expect(document.activeElement).toBe(menuItems[2]);

    fireEvent.keyDown(document, { key: 'Home' });
    expect(document.activeElement).toBe(menuItems[0]);
  });

  it('Esc でメニューが閉じてトリガーボタンへフォーカスが戻る', () => {
    const { items } = createItems();
    render(<PostActionsMenu items={items} />);

    const trigger = screen.getByRole('button', { name: 'その他の操作' });
    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('Tab でメニューが閉じる', () => {
    const { items } = createItems();
    render(<PostActionsMenu items={items} />);

    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    expect(screen.getByRole('menu')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('項目クリックで onSelect が呼ばれてメニューが閉じる', () => {
    const { items, onDelete } = createItems();
    render(<PostActionsMenu items={items} />);

    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '削除' }));

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
