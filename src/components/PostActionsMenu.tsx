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
    <div ref={containerRef} style={{ position: 'relative' }}>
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
          className="glass"
          style={{
            position: 'absolute',
            right: 0,
            bottom: 'calc(100% + 4px)',
            zIndex: 20,
            minWidth: '160px',
            padding: '4px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-color)',
            background: 'var(--bg-card-solid)',
            boxShadow: 'var(--shadow-popover)',
          }}
        >
          {items.map(({ label, icon: Icon, onSelect, danger }, index) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              autoFocus={index === 0}
              onClick={() => {
                setIsOpen(false);
                onSelect();
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                width: '100%',
                padding: '8px 10px',
                background: 'none',
                border: 'none',
                borderRadius: 'var(--radius-sm)',
                color: danger ? 'var(--danger)' : 'var(--text-primary)',
                fontSize: '0.8rem',
                textAlign: 'left',
                cursor: 'pointer',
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
