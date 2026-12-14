import { Pin, Calendar, Hash } from 'lucide-react';
import { ToggleSwitch } from '../ToggleSwitch';
import type { UserPreferences } from '../../hooks/useUserPreferences';
import '../SettingsDrawer.css';

interface PreferencesSectionProps {
  preferences: UserPreferences;
  theme: 'light' | 'dark';
  canAccessDailyReport: boolean;
  canAccessTags: boolean;
  onSetDefaultPinned: (val: boolean) => void;
  onSetDefaultDailyReport: (val: boolean) => void;
  onSetRequireTag: (val: boolean) => void;
}

export function PreferencesSection({
  preferences,
  theme,
  canAccessDailyReport,
  canAccessTags,
  onSetDefaultPinned,
  onSetDefaultDailyReport,
  onSetRequireTag,
}: PreferencesSectionProps) {
  return (
    <section>
      <div className="settings-section__title">
        投稿デフォルト設定 (Post Preferences)
      </div>
      <div className="settings-prefs__list">
        {/* ピン留めデフォルト設定 */}
        <div className="settings-prefs__item">
          <div>
            <div className="settings-prefs__item-title">
              <Pin size={14} className="settings-prefs__icon--pin" />
              <span>ピン留めのデフォルト</span>
            </div>
            <div className="settings-prefs__item-desc">
              新規作成時の初期ピン留め状態
            </div>
          </div>
          <ToggleSwitch
            checked={preferences.defaultPinned}
            activeColor="#f59e0b"
            onChange={onSetDefaultPinned}
            ariaLabel="ピン留めのデフォルト設定"
            title={preferences.defaultPinned ? '現在: ON (クリックでOFF)' : '現在: OFF (クリックでON)'}
            theme={theme}
          />
        </div>

        {/* 日報連携デフォルト設定 (日報DBアクセス可能時のみ表示) */}
        {canAccessDailyReport && (
          <div className="settings-prefs__item">
            <div>
              <div className="settings-prefs__item-title">
                <Calendar size={14} className="settings-prefs__icon--accent" />
                <span>日報連携のデフォルト</span>
              </div>
              <div className="settings-prefs__item-desc">
                当日の日報ページへの自動連携
              </div>
            </div>
            <ToggleSwitch
              checked={preferences.defaultDailyReport}
              activeColor="var(--accent-primary)"
              onChange={onSetDefaultDailyReport}
              ariaLabel="日報連携のデフォルト設定"
              title={
                preferences.defaultDailyReport
                  ? '現在: ON (クリックでOFF)'
                  : '現在: OFF (クリックでON)'
              }
              theme={theme}
            />
          </div>
        )}

        {/* タグ選択の必須化設定 (タグDBアクセス可能時のみ表示) */}
        {canAccessTags && (
          <div className="settings-prefs__item">
            <div>
              <div className="settings-prefs__item-title">
                <Hash size={14} className="settings-prefs__icon--accent" />
                <span>タグ選択の必須化</span>
              </div>
              <div className="settings-prefs__item-desc">
                投稿時に1つ以上のタグ選択を必須にする
              </div>
            </div>
            <ToggleSwitch
              checked={preferences.requireTag}
              activeColor="var(--accent-primary)"
              onChange={onSetRequireTag}
              ariaLabel="タグ選択の必須化設定"
              title={
                preferences.requireTag
                  ? '現在: 必須 (クリックで任意に変更)'
                  : '現在: 任意 (クリックで必須に変更)'
              }
              theme={theme}
            />
          </div>
        )}
      </div>
    </section>
  );
}
