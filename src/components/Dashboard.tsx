import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Database,
  FileText,
  Pin,
  RefreshCw,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { useDashboard } from '../hooks/useDashboard';
import { formatDate, formatFullDate } from '../utils/date';
import { DbStatusCard } from './DbStatusCard';
import './Dashboard.css';

export interface DashboardProps {
  onBack: () => void;
}

function formatShortMonthDay(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  const month = Number.parseInt(parts[1], 10);
  const day = Number.parseInt(parts[2], 10);
  if (Number.isNaN(month) || Number.isNaN(day)) return ymd;
  return `${month}/${day}`;
}

function formatTruncatedNotice(recentTruncated: boolean, pinnedTruncated: boolean): string | null {
  if (recentTruncated && pinnedTruncated) {
    return '※ 集計上限に到達したため、直近30日の最新1,000件・ピン留め最新500件を集計しています';
  }
  if (recentTruncated) {
    return '※ 集計上限に到達したため、直近30日の最新1,000件を集計しています';
  }
  if (pinnedTruncated) {
    return '※ 集計上限に到達したため、ピン留め最新500件を集計しています';
  }
  return null;
}

export function Dashboard({ onBack }: DashboardProps) {
  const { data, isLoading, isRefetching, isError, error, refetch } = useDashboard({
    enabled: true,
  });

  const isWorking = isLoading || isRefetching;
  const summary = data?.summary ?? null;
  const activity = data?.activity ?? null;

  const truncationNotice = summary
    ? formatTruncatedNotice(summary.recentTruncated, summary.pinnedTruncated)
    : null;

  const maxActivityCount = activity
    ? Math.max(...activity.days.map((d) => d.count), 1)
    : 1;

  const startDateLabel = activity && activity.days.length > 0 ? formatShortMonthDay(activity.days[0].date) : '';
  const midDateLabel =
    activity && activity.days.length > 0
      ? formatShortMonthDay(activity.days[Math.floor(activity.days.length / 2)].date)
      : '';
  const endDateLabel =
    activity && activity.days.length > 0
      ? formatShortMonthDay(activity.days[activity.days.length - 1].date)
      : '';

  return (
    <div className="dashboard animate-fade-in">
      {/* セクション1: ダッシュボードヘッダー */}
      <div className="dashboard__header">
        <button
          type="button"
          className="action-chip-btn dashboard__back-btn"
          onClick={onBack}
        >
          <ArrowLeft size={14} />
          <span>タイムラインへ</span>
        </button>

        <h2 className="dashboard__title">ダッシュボード</h2>

        <div className="dashboard__header-meta">
          {data?.timestamp && (
            <time
              className="dashboard__updated-at"
              dateTime={data.timestamp}
              title={`最終更新: ${formatFullDate(data.timestamp)}`}
            >
              {formatDate(data.timestamp)}
            </time>
          )}
          <button
            type="button"
            className="action-chip-btn dashboard__refresh-btn"
            onClick={() => void refetch()}
            disabled={isWorking}
            aria-label="ダッシュボードを更新"
          >
            <RefreshCw size={13} className={isWorking ? 'animate-spin' : ''} />
            <span>更新</span>
          </button>
        </div>
      </div>

      {/* 初回ローディング表示 */}
      {isLoading && !data && (
        <div className="dashboard__state-card glass" role="status" aria-live="polite">
          <RefreshCw size={18} className="animate-spin dashboard__state-icon" />
          <span>ダッシュボードを集計中...</span>
        </div>
      )}

      {/* 通信エラー時 */}
      {isError && !data && (
        <div className="dashboard__state-card dashboard__state-card--error glass" role="alert">
          <AlertTriangle size={18} className="dashboard__state-icon--error" />
          <div className="dashboard__state-body">
            <p className="dashboard__state-title">ダッシュボードの取得に失敗しました</p>
            <p className="dashboard__state-desc">
              {error instanceof Error && error.message
                ? error.message
                : '通信状態を確認して再試行してください'}
            </p>
          </div>
          <button type="button" className="retry-btn" onClick={() => void refetch()}>
            <RefreshCw size={13} />
            <span>再試行</span>
          </button>
        </div>
      )}

      {/* 環境変数未設定時の警告 */}
      {data && !data.environment.configured && (
        <div className="dashboard__env-warning glass" role="alert">
          <AlertTriangle size={16} className="dashboard__env-warning-icon" />
          <div>
            <p className="dashboard__env-warning-title">必須の環境変数が未設定です</p>
            {data.environment.missing && data.environment.missing.length > 0 && (
              <p className="dashboard__env-warning-desc">
                未設定: {data.environment.missing.join(', ')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* メインデータ表示 */}
      {data && (
        <>
          {/* セクション2: ポスト DB サマリー（KPI カード） */}
          <section className="dashboard__section" aria-labelledby="dashboard-summary-heading">
            <h3 id="dashboard-summary-heading" className="dashboard__section-title">
              ポスト DB サマリー
            </h3>

            {summary ? (
              <>
                <div className="dashboard__kpi-grid">
                  {/* ピン留め (全期間) */}
                  <div className="dashboard__kpi-card glass">
                    <div className="dashboard__kpi-label">
                      <Pin size={14} className="dashboard__kpi-icon--pin" />
                      <span>ピン留め (全期間)</span>
                    </div>
                    {summary.pinnedCount !== null ? (
                      <div className="dashboard__kpi-value">
                        {summary.pinnedCount.toLocaleString()}
                        {summary.pinnedTruncated ? '+' : ''}
                        <span className="dashboard__kpi-unit">件</span>
                      </div>
                    ) : (
                      <div className="dashboard__kpi-muted">未設定</div>
                    )}
                  </div>

                  {/* 直近の投稿 (7日 / 30日) */}
                  <div className="dashboard__kpi-card glass">
                    <div className="dashboard__kpi-label">
                      <FileText size={14} className="dashboard__kpi-icon--accent" />
                      <span>直近の投稿</span>
                    </div>
                    <div className="dashboard__kpi-value">
                      {summary.last7DaysCount.toLocaleString()}
                      <span className="dashboard__kpi-unit">件 (7日)</span>
                    </div>
                    <div className="dashboard__kpi-sub">
                      {summary.last30DaysCount.toLocaleString()}
                      {summary.recentTruncated ? '+' : ''} 件 (30日)
                    </div>
                  </div>

                  {/* 日報連携済み (直近 30 日) */}
                  <div className="dashboard__kpi-card glass">
                    <div className="dashboard__kpi-label">
                      <Calendar size={14} className="dashboard__kpi-icon--accent" />
                      <span>日報連携 (30日)</span>
                    </div>
                    {summary.dailyReportLinkedCount !== null &&
                    summary.dailyReportLinkedRate !== null ? (
                      <div className="dashboard__kpi-value">
                        {summary.dailyReportLinkedCount.toLocaleString()}
                        <span className="dashboard__kpi-unit">
                          件 ({summary.dailyReportLinkedRate}%)
                        </span>
                      </div>
                    ) : (
                      <div className="dashboard__kpi-muted">—</div>
                    )}
                    {summary.dailyReportLinkedCount === null && (
                      <div className="dashboard__kpi-sub">日報連携未設定</div>
                    )}
                  </div>

                  {/* タグ未設定 (直近 30 日) */}
                  <div className="dashboard__kpi-card glass">
                    <div className="dashboard__kpi-label">
                      <Tag size={14} className="dashboard__kpi-icon--tags" />
                      <span>タグ未設定 (30日)</span>
                    </div>
                    {summary.untaggedCount !== null && summary.untaggedRate !== null ? (
                      <div className="dashboard__kpi-value">
                        {summary.untaggedCount.toLocaleString()}
                        <span className="dashboard__kpi-unit">
                          件 ({summary.untaggedRate}%)
                        </span>
                      </div>
                    ) : (
                      <div className="dashboard__kpi-muted">—</div>
                    )}
                    {summary.untaggedCount === null && (
                      <div className="dashboard__kpi-sub">タグ機能未設定</div>
                    )}
                  </div>
                </div>

                {truncationNotice && (
                  <p className="dashboard__notice">{truncationNotice}</p>
                )}
              </>
            ) : (
              <div className="dashboard__empty-panel glass">
                ポスト DB に接続できないため、サマリーを集計できませんでした。
              </div>
            )}
          </section>

          {/* セクション3: 投稿アクティビティ（直近 14 日間） */}
          {activity && summary && (
            <section className="dashboard__section" aria-labelledby="dashboard-activity-heading">
              <div className="dashboard__section-header">
                <h3 id="dashboard-activity-heading" className="dashboard__section-title">
                  投稿アクティビティ（直近 {activity.rangeDays} 日間）
                </h3>
                <span
                  className="dashboard__latest-post"
                  title={summary.latestPostAt ? formatFullDate(summary.latestPostAt) : undefined}
                >
                  最終投稿: {summary.latestPostAt ? formatDate(summary.latestPostAt) : '投稿なし'}
                </span>
              </div>

              <div className="dashboard__activity-card glass">
                <div
                  className="dashboard__activity-bars"
                  role="list"
                  aria-label="直近14日間の日別投稿数"
                >
                  {activity.days.map((day) => {
                    const heightPct =
                      day.count === 0
                        ? 0
                        : Math.max(Math.round((day.count / maxActivityCount) * 100), 8);
                    const label = `${day.date}: ${day.count}件`;
                    return (
                      <div
                        key={day.date}
                        className="dashboard__activity-col"
                        role="listitem"
                        title={label}
                        aria-label={label}
                      >
                        <div className="dashboard__activity-track">
                          <div
                            className={`dashboard__activity-bar${day.count === 0 ? ' dashboard__activity-bar--zero' : ''}`}
                            style={day.count > 0 ? { height: `${heightPct}%` } : undefined}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="dashboard__activity-axis" aria-hidden="true">
                  <span>{startDateLabel}</span>
                  <span>{midDateLabel}</span>
                  <span>{endDateLabel}</span>
                </div>
              </div>
            </section>
          )}

          {/* セクション4: 接続データベース概要 */}
          <section className="dashboard__section" aria-labelledby="dashboard-dbs-heading">
            <h3 id="dashboard-dbs-heading" className="dashboard__section-title">
              接続データベース概要
            </h3>

            <div className="dashboard__db-list">
              {/* ポスト DB */}
              <DbStatusCard
                title={data.postsDb.title || 'ポストDB'}
                icon={<Database size={13} className="dashboard__db-icon--accent" />}
                connected={data.postsDb.connected}
                configured={true}
                idMasked={data.postsDb.idMasked}
                properties={data.postsDb.properties}
                error={data.postsDb.error}
                warning={data.postsDb.warning}
              />

              {/* タグ DB */}
              <DbStatusCard
                title={data.tagsDb.title || 'タグDB'}
                icon={<Database size={13} className="dashboard__db-icon--tags" />}
                connected={data.tagsDb.connected}
                configured={data.tagsDb.configured}
                idMasked={data.tagsDb.idMasked}
                extraInfo={
                  data.tagsDb.connected && typeof data.tagsDb.tagsCount === 'number' ? (
                    <span className="dashboard__db-extra">
                      {data.tagsDb.tagsCount.toLocaleString()}
                      {data.tagsDb.tagsTruncated ? '+' : ''}件のタグ登録
                      {typeof data.tagsDb.tagsLimit === 'number'
                        ? `（選択上限 ${data.tagsDb.tagsLimit}件）`
                        : ''}
                    </span>
                  ) : undefined
                }
                error={data.tagsDb.error}
                warning={data.tagsDb.warning}
              />

              {/* 日報 DB */}
              <DbStatusCard
                title={data.dailyReportDb.title || '日報DB'}
                icon={<Calendar size={13} className="dashboard__db-icon--accent" />}
                connected={data.dailyReportDb.connected}
                configured={data.dailyReportDb.configured}
                idMasked={data.dailyReportDb.idMasked}
                extraInfo={
                  data.dailyReportDb.connected &&
                  typeof data.dailyReportDb.todayPageExists === 'boolean' ? (
                    <span
                      className={`dashboard__db-extra${
                        data.dailyReportDb.todayPageExists
                          ? ' dashboard__db-extra--ok'
                          : ' dashboard__db-extra--muted'
                      }`}
                    >
                      本日の日報: {data.dailyReportDb.todayPageExists ? '作成済み' : '未作成'}
                    </span>
                  ) : undefined
                }
                error={data.dailyReportDb.error}
                warning={data.dailyReportDb.warning}
              />

              {/* API 認証キー */}
              <div className="dashboard__auth-row">
                <div className="dashboard__auth-label">
                  <ShieldCheck size={14} className="dashboard__db-icon--success" />
                  <span>API認証キー</span>
                </div>
                <span className="dashboard__auth-value">
                  {data.environment.notionApiKeyConfigured === false ? '未設定' : '設定済み'}
                </span>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
