import { RefreshCw, Database, Calendar, ShieldCheck } from 'lucide-react';
import { DbStatusCard } from '../DbStatusCard';
import type { StatusData } from '../../types';
import '../SettingsDrawer.css';

interface ConnectionStatusSectionProps {
  statusData?: StatusData;
  isLoading: boolean;
  isWorking: boolean;
  onRefetch: () => void;
}

export function ConnectionStatusSection({
  statusData,
  isLoading,
  isWorking,
  onRefetch,
}: ConnectionStatusSectionProps) {
  return (
    <section>
      <div className="settings-section__header">
        <div className="settings-section__title">Notion 接続状況</div>
        <button
          type="button"
          onClick={onRefetch}
          disabled={isWorking}
          className="settings-connection__refetch"
          title="接続状態を再チェック"
        >
          <RefreshCw size={11} className={isWorking ? 'animate-spin' : ''} />
          <span>再検証</span>
        </button>
      </div>

      {isLoading ? (
        <div className="settings-connection__loading">
          <RefreshCw size={14} className="animate-spin" />
          <span>Notion接続を確認中...</span>
        </div>
      ) : statusData ? (
        <div className="settings-connection__list">
          {/* Posts データベース */}
          <DbStatusCard
            title={statusData.postsDb?.title || 'ポストDB'}
            icon={<Database size={13} className="settings-connection__icon--accent" />}
            connected={statusData.postsDb?.connected}
            idMasked={statusData.postsDb?.idMasked}
            properties={statusData.postsDb?.properties}
            error={statusData.postsDb?.error}
            warning={statusData.postsDb?.warning}
          />

          {/* Tags データベース (シークレット設定時のみ表示) */}
          {statusData.tagsDb?.configured && (
            <DbStatusCard
              title={statusData.tagsDb?.title || 'タグDB'}
              icon={<Database size={13} className="settings-connection__icon--tags" />}
              connected={statusData.tagsDb?.connected}
              configured={statusData.tagsDb?.configured ?? false}
              idMasked={statusData.tagsDb?.idMasked}
              extraInfo={
                statusData.tagsDb?.connected && typeof statusData.tagsDb?.tagsCount === 'number' ? (
                  <span className="settings-connection__extra-info">
                    {statusData.tagsDb.tagsCount}件のタグ登録
                  </span>
                ) : undefined
              }
              error={statusData.tagsDb?.error}
              warning={statusData.tagsDb?.warning}
            />
          )}

          {/* 日報データベース (DB_日報) (シークレット設定時のみ表示) */}
          {statusData.dailyReportDb?.configured && (
            <DbStatusCard
              title={statusData.dailyReportDb?.title || '日報DB'}
              icon={<Calendar size={13} className="settings-connection__icon--accent" />}
              connected={statusData.dailyReportDb?.connected}
              configured={statusData.dailyReportDb?.configured ?? false}
              idMasked={statusData.dailyReportDb?.idMasked}
              extraInfo={
                statusData.dailyReportDb?.connected ? (
                  <span className="settings-connection__extra-info">連携中</span>
                ) : undefined
              }
              error={statusData.dailyReportDb?.error}
              warning={statusData.dailyReportDb?.warning}
            />
          )}

          {/* API認証ステータス */}
          <div className="settings-connection__auth">
            <div className="settings-connection__auth-label">
              <ShieldCheck size={14} className="settings-connection__icon--success" />
              <span>API認証キー</span>
            </div>
            <span className="settings-connection__auth-value">
              {statusData.environment?.notionApiKeyConfigured === false ? '未設定' : '設定済み'}
            </span>
          </div>
        </div>
      ) : (
        <div className="settings-connection__empty">
          ステータス情報が取得できませんでした
        </div>
      )}
    </section>
  );
}
