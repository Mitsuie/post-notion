import { useState, useRef, useEffect, useId, useCallback } from 'react';
import { Hash, Search, X } from 'lucide-react';
import type { Tag } from '../types';

interface TagPickerProps {
  availableTags: Tag[];
  selectedTags: Tag[];
  onToggleTag: (tag: Tag) => void;
  isRequired?: boolean;
  limit?: number | null;
}

function filterTagsByQuery(tags: Tag[], searchQuery: string): Tag[] {
  const query = searchQuery.toLowerCase().trim();
  if (!query) return tags;
  return tags.filter((tag) => tag.name.toLowerCase().includes(query));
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
  const listboxId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // タグ検索フィルタリング（ナンバリング "01" や文字 "Obsidian" に対応）
  const filteredTags = filterTagsByQuery(availableTags, searchQuery);
  const effectiveActiveIndex =
    activeIndex >= 0 && activeIndex < filteredTags.length ? activeIndex : -1;

  const closePopover = useCallback((focusTrigger = false) => {
    setIsOpen(false);
    setActiveIndex(-1);
    if (focusTrigger) {
      triggerRef.current?.focus();
    }
  }, []);

  // 外側クリック・Esc でポップオーバーを閉じる（Esc の場合はトリガーボタンへフォーカスを戻す）
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        closePopover(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePopover(true);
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
  }, [isOpen, closePopover]);

  // キーボード操作でアクティブ候補が移動した際、リストのスクロール位置を追従させる
  useEffect(() => {
    if (isOpen && effectiveActiveIndex >= 0) {
      optionRefs.current[effectiveActiveIndex]?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [isOpen, effectiveActiveIndex]);

  const handleSearchChange = (nextQuery: string) => {
    setSearchQuery(nextQuery);
    const nextFiltered = filterTagsByQuery(availableTags, nextQuery);
    setActiveIndex(nextFiltered.length > 0 ? 0 : -1);
  };

  const handleSelectTag = (tag: Tag) => {
    onToggleTag(tag);
    if (limit === 1) {
      closePopover(true);
    }
  };

  return (
    <div
      className="tag-picker"
      ref={pickerRef}
      onBlur={(e) => {
        if (isOpen && e.relatedTarget && !pickerRef.current?.contains(e.relatedTarget as Node)) {
          closePopover(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="mobile-icon-btn tag-picker__trigger"
        onClick={() => {
          if (isOpen) {
            closePopover(false);
          } else {
            setIsOpen(true);
            setActiveIndex(-1);
          }
        }}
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
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Tab') {
                  if (e.shiftKey) {
                    e.preventDefault();
                    closePopover(true);
                  } else if (filteredTags.length === 0) {
                    closePopover(false);
                  }
                  return;
                }
                if (e.key === 'ArrowDown' && filteredTags.length > 0) {
                  e.preventDefault();
                  setActiveIndex(0);
                  listRef.current?.focus();
                }
              }}
              placeholder="番号(01)やキーワードで検索..."
              aria-label="タグを検索"
              autoFocus
              className="input-comment tag-picker__search-input"
            />
            {searchQuery && (
              <button
                type="button"
                tabIndex={-1}
                className="tag-picker__search-clear"
                onClick={() => {
                  handleSearchChange('');
                  searchInputRef.current?.focus();
                }}
                aria-label="検索語をクリア"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* タグ候補リスト */}
          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label="タグ一覧"
            aria-multiselectable={limit !== 1 || undefined}
            tabIndex={filteredTags.length > 0 ? 0 : -1}
            aria-activedescendant={
              effectiveActiveIndex >= 0 && filteredTags[effectiveActiveIndex]
                ? `${listboxId}-option-${filteredTags[effectiveActiveIndex].id}`
                : undefined
            }
            className="tag-picker__list"
            onFocus={() => {
              if (filteredTags.length > 0 && effectiveActiveIndex < 0) {
                setActiveIndex(0);
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (filteredTags.length === 0) return;

              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  prev < 0 ? 0 : Math.min(prev + 1, filteredTags.length - 1)
                );
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) => (prev <= 0 ? 0 : prev - 1));
                return;
              }
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                const targetTag = filteredTags[effectiveActiveIndex];
                if (targetTag) {
                  handleSelectTag(targetTag);
                }
                return;
              }
              if (e.key === 'Tab' && !e.shiftKey) {
                closePopover(false);
              }
            }}
          >
            {filteredTags.length === 0 ? (
              <div className="tag-picker__empty">
                該当するタグがありません
              </div>
            ) : (
              filteredTags.map((tag, index) => {
                const isSelected = selectedTags.some((t) => t.id === tag.id);
                const isActive = index === effectiveActiveIndex;
                return (
                  <button
                    key={tag.id}
                    ref={(el) => {
                      optionRefs.current[index] = el;
                    }}
                    id={`${listboxId}-option-${tag.id}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    className={`tag-dropdown-item${isSelected ? ' selected' : ''}${isActive ? ' active' : ''}`}
                    onClick={() => handleSelectTag(tag)}
                    aria-selected={isSelected}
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
