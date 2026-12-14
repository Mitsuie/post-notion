import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';

export interface PostActionsMenuItem {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
}

/**
 * 投稿カードの「…」メニュー
 * - 外側クリック・Esc・Tab で閉じる（Esc の場合はトリガーボタンへフォーカスを戻す）
 * - ArrowDown / ArrowUp（循環）・Home / End でメニュー項目間を移動できる
 */
export function PostActionsMenu({ items }: { items: PostActionsMenuItem[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
        return;
      }

      if (e.key === 'Tab') {
        setIsOpen(false);
        return;
      }

      const menuItems = Array.from(
        menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
      );
      if (menuItems.length === 0) return;

      const currentIndex = menuItems.findIndex((el) => el === document.activeElement);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % menuItems.length;
        menuItems[nextIndex]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIndex =
          currentIndex === -1
            ? menuItems.length - 1
            : (currentIndex - 1 + menuItems.length) % menuItems.length;
        menuItems[prevIndex]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        menuItems[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        menuItems[menuItems.length - 1]?.focus();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="post-actions-menu">
      <button
        ref={triggerRef}
        type="button"
        className="card-action-btn"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="その他の操作"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        title="その他の操作"
      >
        <MoreHorizontal size={14} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          role="menu"
          className="glass post-actions-menu__panel"
        >
          {items.map(({ label, icon: Icon, onSelect, danger }, index) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              autoFocus={index === 0}
              className={
                danger
                  ? 'post-actions-menu__item post-actions-menu__item--danger'
                  : 'post-actions-menu__item'
              }
              onClick={() => {
                setIsOpen(false);
                onSelect();
              }}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
