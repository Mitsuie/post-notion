import { Filter, Calendar, Tag as TagIcon, X, RotateCcw, Search } from 'lucide-react';

interface ActiveFilterChipsProps {
  isFiltered: boolean;
  isDateFiltered: boolean;
  dateFilterLabel: string;
  selectedTagIds: string[];
  tagMap: Map<string, string>;
  keyword?: string;
  onClearKeyword?: () => void;
  onClearDateFilter: () => void;
  onToggleTag: (tagId: string) => void;
  onResetDefault: () => void;
  onClearAll: () => void;
  showResetDefault?: boolean;
}

export function ActiveFilterChips({
  isFiltered,
  isDateFiltered,
  dateFilterLabel,
  selectedTagIds,
  tagMap,
  keyword = '',
  onClearKeyword,
  onClearDateFilter,
  onToggleTag,
  onResetDefault,
  onClearAll,
  showResetDefault = false,
}: ActiveFilterChipsProps) {
  if (!isFiltered) return null;

  return (
    <div className="active-filter-chips">
      <span className="active-filter-chips__label">
        <Filter size={11} />
        適用中:
      </span>

      {/* 作成日チップ */}
      {isDateFiltered && (
        <span className="active-filter-chips__chip">
          <Calendar size={11} />
          <span>作成日: {dateFilterLabel}</span>
          <button
            type="button"
            className="active-filter-chips__chip-remove"
            onClick={onClearDateFilter}
            aria-label="作成日フィルターを解除"
            title="作成日フィルターを解除（全期間表示）"
          >
            <X size={11} />
          </button>
        </span>
      )}

      {/* キーワードチップ */}
      {keyword && (
        <span className="active-filter-chips__chip">
          <Search size={11} />
          <span>キーワード: {keyword}</span>
          <button
            type="button"
            className="active-filter-chips__chip-remove"
            onClick={onClearKeyword}
            aria-label="キーワードの絞り込みを解除"
            title="キーワードの絞り込みを解除"
          >
            <X size={11} />
          </button>
        </span>
      )}

      {/* 選択された各タグチップ */}
      {selectedTagIds.map((tagId) => {
        const tagName = tagMap.get(tagId) || 'タグ';
        return (
          <span key={tagId} className="active-filter-chips__chip">
            <TagIcon size={11} />
            <span>{tagName}</span>
            <button
              type="button"
              className="active-filter-chips__chip-remove"
              onClick={() => onToggleTag(tagId)}
              aria-label={`タグ「${tagName}」の絞り込みを解除`}
              title={`「${tagName}」の絞り込みを解除`}
            >
              <X size={11} />
            </button>
          </span>
        );
      })}

      {/* クイック操作ボタン */}
      <div className="active-filter-chips__actions">
        {showResetDefault && (
          <button
            type="button"
            className="text-btn-muted"
            onClick={onResetDefault}
            title="デフォルト（直近30日間・タグ全件）に戻す"
          >
            <RotateCcw size={10} />
            <span>初期状態に戻す</span>
          </button>
        )}

        <button
          type="button"
          className="text-btn-muted active-filter-chips__clear-all"
          onClick={onClearAll}
          title="すべてのフィルターを解除して全投稿を表示"
        >
          すべて解除
        </button>
      </div>
    </div>
  );
}
