import { RefreshCw } from 'lucide-react';
import '../SettingsDrawer.css';

interface SyncSectionProps {
  onRefreshAll: () => Promise<void>;
  isRefreshingAll: boolean;
}

export function SyncSection({ onRefreshAll, isRefreshingAll }: SyncSectionProps) {
  return (
    <section>
      <div className="settings-section__title">
        データ同期 (Sync)
      </div>
      <button
        type="button"
        className="btn-sync-action"
        onClick={onRefreshAll}
        disabled={isRefreshingAll}
      >
        <RefreshCw size={13} className={isRefreshingAll ? 'animate-spin' : ''} />
        <span>{isRefreshingAll ? 'Notionから再取得中...' : 'すべてのデータを再取得（キャッシュクリア）'}</span>
      </button>
    </section>
  );
}
