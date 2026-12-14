import { useState, useRef, useEffect } from 'react';
import { Hash, Search, X } from 'lucide-react';
import type { Tag } from '../types';

interface TagPickerProps {
  availableTags: Tag[];
  selectedTags: Tag[];
  onToggleTag: (tag: Tag) => void;
  isRequired?: boolean;
  limit?: number | null;
}

/**
 * タグ選択ボタンおよびインクリメンタル検索ポップオーバー
 */
export function TagPicker({
  availableTags,
  selectedTags,
  onToggleTag,
  isRequired = false,
  limit,
}: TagPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // 外側クリック・Esc でポップオーバーを閉じる（Esc の場合はトリガーボタンへフォーカスを戻す）
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // タグ検索フィルタリング（ナンバリング "01" や文字 "Obsidian" に対応）
  const filteredTags = availableTags.filter((tag) => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) return true;
    return tag.name.toLowerCase().includes(query);
  });

  return (
    <div className="tag-picker" ref={pickerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="mobile-icon-btn tag-picker__trigger"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        title={isRequired && selectedTags.length === 0 ? 'タグ選択（必須）' : 'タグ選択'}
      >
        <Hash size={14} />
        <span className="hide-on-mobile">タグ選択</span>
        <span className="show-on-mobile">タグ</span>
        {isRequired && selectedTags.length === 0 && (
          <span className="tag-picker__required" title="タグの選択が必須です">
            *
          </span>
        )}
        {selectedTags.length > 0 && (
          <span className="tag-picker__count">
            {selectedTags.length}
          </span>
        )}
      </button>

      {/* タグインクリメンタル検索ポップオーバー (最前面に完全固定) */}
      {isOpen && (
        <div className="popover-solid tag-picker__popover">
          {/* 検索入力欄（先頭番号やキーワードでヒット） */}
          <div className="tag-picker__search">
            <Search size={14} className="tag-picker__search-icon" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="番号(01)やキーワードで検索..."
              aria-label="タグを検索"
              autoFocus
              className="input-comment tag-picker__search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className="tag-picker__search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="検索語をクリア"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* タグ候補リスト */}
          <div className="tag-picker__list">
            {filteredTags.length === 0 ? (
              <div className="tag-picker__empty">
                該当するタグがありません
              </div>
            ) : (
              filteredTags.map((tag) => {
                const isSelected = selectedTags.some((t) => t.id === tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    className={`tag-dropdown-item${isSelected ? ' selected' : ''}`}
                    onClick={() => onToggleTag(tag)}
                    aria-pressed={isSelected}
                  >
                    <span className="tag-picker__item-name">
                      {tag.name}
                    </span>
                    {isSelected && (
                      <span className="tag-picker__item-check">
                        ✓
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* 1件制限時のフッター表示 */}
          {limit === 1 && (
            <div className="tag-picker__limit-note">
              1件のみ選択可
            </div>
          )}
        </div>
      )}
    </div>
  );
}
