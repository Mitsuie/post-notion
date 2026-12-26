import { useState } from 'react';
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
import {
  buildHeatmapWeeks,
  formatActivityDateWithWeekday,
  getHeatmapLevel,
  WEEKDAY_LABELS,
  type WeekStartDay,
} from '../utils/dashboardActivity';
import { formatDate, formatFullDate } from '../utils/date';
import { getItem, setItem, STORAGE_KEYS } from '../utils/storage';
import { DbStatusCard } from './DbStatusCard';
import './Dashboard.css';

export interface DashboardProps {
  onBack: () => void;
}

type ActivityRange = 14 | 30;
type ChartMode = 'heatmap' | 'bar';

const LEGEND_LEVELS = [0, 1, 2, 3, 4] as const;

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

  const [activityRange, setActivityRange] = useState<ActivityRange>(30);
  const [chartMode, setChartMode] = useState<ChartMode>('heatmap');
  const [weekStart, setWeekStart] = useState<WeekStartDay>(() =>
    getItem(STORAGE_KEYS.dashboardWeekStart) === 'sun' ? 'sun' : 'mon'
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const isWorking = isLoading || isRefetching;
  const summary = data?.summary ?? null;
  const activity = data?.activity ?? null;

  const truncationNotice = summary
    ? formatTruncatedNotice(summary.recentTruncated, summary.pinnedTruncated)
    : null;

  const visibleDays = activity
    ? activityRange === 14
      ? activity.days.slice(-14)
      : activity.days
    : [];

  const selectedDay = selectedDate
    ? (visibleDays.find((d) => d.date === selectedDate) ?? null)
    : null;

  const periodTotal = visibleDays.reduce((sum, d) => sum + d.count, 0);
  const maxActivityCount = Math.max(...visibleDays.map((d) => d.count), 1);
  const heatmapWeeks = buildHeatmapWeeks(visibleDays, weekStart);
  const weekdayLabels = WEEKDAY_LABELS[weekStart];

  const startDateLabel =
    visibleDays.length > 0 ? formatShortMonthDay(visibleDays[0].date) : '';
  const midDateLabel =
    visibleDays.length > 0
      ? formatShortMonthDay(visibleDays[Math.floor(visibleDays.length / 2)].date)
      : '';
  const endDateLabel =
    visibleDays.length > 0
      ? formatShortMonthDay(visibleDays[visibleDays.length - 1].date)
      : '';

  const handleSelectRange = (nextRange: ActivityRange) => {
    setActivityRange(nextRange);
    if (selectedDate && activity) {
      const nextDays = nextRange === 14 ? activity.days.slice(-14) : activity.days;
      if (!nextDays.some((d) => d.date === selectedDate)) {
        setSelectedDate(null);
      }
    }
  };

  const handleSelectWeekStart = (nextWeekStart: WeekStartDay) => {
    setWeekStart(nextWeekStart);
    setItem(STORAGE_KEYS.dashboardWeekStart, nextWeekStart);
  };

  const handleToggleDate = (date: string) => {
    setSelectedDate((prev) => (prev === date ? null : date));
  };

  return (
    <div className="dashboard animate-fade-in">
      {/* セクション1: ダッシュボードヘッダー（2段構成） */}
      <div className="dashboard__header">
        <div className="dashboard__header-nav">
          <button
            type="button"
            className="action-chip-btn dashboard__back-btn"
            onClick={onBack}
          >
            <ArrowLeft size={14} />
            <span>タイムラインへ</span>
          </button>
        </div>

        <div className="dashboard__header-main">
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
                    <div className="dashboard__kpi-value dashboard__kpi-value--compact">
                      <span className="dashboard__kpi-pair">
                        {summary.last7DaysCount.toLocaleString()}
                        <span className="dashboard__kpi-unit">件 (7日)</span>
                      </span>
                      <span className="dashboard__kpi-sep" aria-hidden="true">/</span>
                      <span className="dashboard__kpi-pair">
                        {summary.last30DaysCount.toLocaleString()}
                        {summary.recentTruncated ? '+' : ''}
                        <span className="dashboard__kpi-unit">件 (30日)</span>
                      </span>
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

          {/* セクション3: 投稿アクティビティ（期間切替＋ヒートマップ／棒グラフ） */}
          {activity && summary && (
            <section className="dashboard__section" aria-labelledby="dashboard-activity-heading">
              <div className="dashboard__section-header">
                <h3 id="dashboard-activity-heading" className="dashboard__section-title">
                  投稿アクティビティ
                </h3>
                <span
                  className="dashboard__latest-post"
                  title={summary.latestPostAt ? formatFullDate(summary.latestPostAt) : undefined}
                >
                  最終投稿: {summary.latestPostAt ? formatDate(summary.latestPostAt) : '投稿なし'}
                </span>
              </div>

              <div className="dashboard__activity-card glass">
                {/* カード内ツールバー */}
                <div className="dashboard__activity-toolbar">
                  <div className="dashboard__segment" role="group" aria-label="表示期間">
                    <button
                      type="button"
                      className="dashboard__segment-btn"
                      aria-pressed={activityRange === 14}
                      onClick={() => handleSelectRange(14)}
                    >
                      14日
                    </button>
                    <button
                      type="button"
                      className="dashboard__segment-btn"
                      aria-pressed={activityRange === 30}
                      onClick={() => handleSelectRange(30)}
                    >
                      30日
                    </button>
                  </div>

                  <div className="dashboard__segment" role="group" aria-label="表示形式">
                    <button
                      type="button"
                      className="dashboard__segment-btn"
                      aria-pressed={chartMode === 'heatmap'}
                      onClick={() => setChartMode('heatmap')}
                    >
                      ヒートマップ
                    </button>
                    <button
                      type="button"
                      className="dashboard__segment-btn"
                      aria-pressed={chartMode === 'bar'}
                      onClick={() => setChartMode('bar')}
                    >
                      棒
                    </button>
                  </div>
                </div>

                {chartMode === 'heatmap' ? (
                  /* 週カレンダー型ヒートマップ */
                  <div
                    className="dashboard__heatmap"
                    role="group"
                    aria-label={`直近${visibleDays.length}日間の投稿ヒートマップ`}
                  >
                    <div className="dashboard__heatmap-weekdays" aria-hidden="true">
                      <span className="dashboard__heatmap-week-spacer" />
                      <div className="dashboard__heatmap-grid">
                        {weekdayLabels.map((dayLabel) => (
                          <span key={dayLabel} className="dashboard__heatmap-weekday">
                            {dayLabel}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="dashboard__heatmap-rows">
                      {heatmapWeeks.map((week, weekIndex) => (
                        <div key={`${week.label}-${weekIndex}`} className="dashboard__heatmap-row">
                          <span className="dashboard__heatmap-week-label">{week.label}</span>
                          <div className="dashboard__heatmap-grid">
                            {week.cells.map((cell, colIndex) => {
                              if (!cell) {
                                return (
                                  <span
                                    key={`empty-${weekIndex}-${colIndex}`}
                                    className="dashboard__heatmap-cell dashboard__heatmap-cell--empty"
                                    aria-hidden="true"
                                  />
                                );
                              }
                              const level = getHeatmapLevel(cell.count, maxActivityCount);
                              const isSelected = selectedDay?.date === cell.date;
                              const label = `${formatActivityDateWithWeekday(cell.date)}: ${cell.count}件`;
                              return (
                                <button
                                  key={cell.date}
                                  type="button"
                                  className={`dashboard__heatmap-cell dashboard__heatmap-cell--l${level}${
                                    isSelected ? ' dashboard__heatmap-cell--selected' : ''
                                  }`}
                                  aria-pressed={isSelected}
                                  title={label}
                                  aria-label={label}
                                  onClick={() => handleToggleDate(cell.date)}
                                />
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  /* 棒グラフビュー */
                  <div className="dashboard__bar-view">
                    <div
                      className={`dashboard__activity-bars${
                        visibleDays.length > 14 ? ' dashboard__activity-bars--dense' : ''
                      }`}
                      role="group"
                      aria-label={`直近${visibleDays.length}日間の日別投稿数`}
                    >
                      {visibleDays.map((day) => {
                        const heightPct =
                          day.count === 0
                            ? 0
                            : Math.max(Math.round((day.count / maxActivityCount) * 100), 8);
                        const isSelected = selectedDay?.date === day.date;
                        const label = `${formatActivityDateWithWeekday(day.date)}: ${day.count}件`;
                        return (
                          <button
                            key={day.date}
                            type="button"
                            className={`dashboard__activity-col${
                              isSelected ? ' dashboard__activity-col--selected' : ''
                            }`}
                            aria-pressed={isSelected}
                            title={label}
                            aria-label={label}
                            onClick={() => handleToggleDate(day.date)}
                          >
                            <span className="dashboard__activity-track">
                              <span
                                className={`dashboard__activity-bar${
                                  day.count === 0 ? ' dashboard__activity-bar--zero' : ''
                                }`}
                                style={day.count > 0 ? { height: `${heightPct}%` } : undefined}
                              />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="dashboard__activity-axis" aria-hidden="true">
                      <span>{startDateLabel}</span>
                      <span>{midDateLabel}</span>
                      <span>{endDateLabel}</span>
                    </div>
                  </div>
                )}

                {/* インライン詳細行（固定最小高さ） */}
                <div className="dashboard__activity-detail" aria-live="polite">
                  {selectedDay ? (
                    <span className="dashboard__activity-detail-selected">
                      選択中: {formatActivityDateWithWeekday(selectedDay.date)} —{' '}
                      {selectedDay.count.toLocaleString()} 件
                    </span>
                  ) : (
                    <span className="dashboard__activity-detail-hint">
                      期間合計: {periodTotal.toLocaleString()} 件（日付をタップして件数を表示）
                    </span>
                  )}
                </div>

                {/* ヒートマップフッター行（開始曜日切替＋濃淡凡例） */}
                {chartMode === 'heatmap' && (
                  <div className="dashboard__heatmap-footer">
                    <div className="dashboard__segment" role="group" aria-label="週の開始曜日">
                      <button
                        type="button"
                        className="dashboard__segment-btn"
                        aria-pressed={weekStart === 'mon'}
                        onClick={() => handleSelectWeekStart('mon')}
                      >
                        月始
                      </button>
                      <button
                        type="button"
                        className="dashboard__segment-btn"
                        aria-pressed={weekStart === 'sun'}
                        onClick={() => handleSelectWeekStart('sun')}
                      >
                        日始
                      </button>
                    </div>

                    <div className="dashboard__heatmap-legend" aria-hidden="true">
                      <span>少</span>
                      <div className="dashboard__heatmap-legend-swatches">
                        {LEGEND_LEVELS.map((lvl) => (
                          <span
                            key={lvl}
                            className={`dashboard__heatmap-swatch dashboard__heatmap-cell--l${lvl}`}
                          />
                        ))}
                      </div>
                      <span>多</span>
                    </div>
                  </div>
                )}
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
