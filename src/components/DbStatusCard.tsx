import type { ReactNode } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import './SettingsDrawer.css';

interface DbStatusCardProps {
  title: string;
  icon: ReactNode;
  connected?: boolean;
  configured?: boolean;
  idMasked?: string;
  extraInfo?: React.ReactNode;
  properties?: string[];
  error?: string;
  // 接続はできているが注意が必要な状態（データソースが複数ある等）
  warning?: string;
}

/**
 * データベース接続状態の診断カード
 */
export function DbStatusCard({
  title,
  icon,
  connected,
  configured = true,
  idMasked,
  extraInfo,
  properties,
  error,
  warning,
}: DbStatusCardProps) {
  const badgeModifier = connected
    ? 'db-status-card__badge--ok'
    : configured === false
      ? 'db-status-card__badge--unconfigured'
      : 'db-status-card__badge--error';

  return (
    <div className="db-status-card">
      <div className="db-status-card__header">
        <div className="db-status-card__title">
          {icon}
          <span>{title}</span>
        </div>
        {connected ? (
          <span className={`db-status-card__badge ${badgeModifier}`}>
            <CheckCircle2 size={11} />
            正常
          </span>
        ) : (
          <span className={`db-status-card__badge ${badgeModifier}`}>
            <AlertCircle size={11} />
            {configured === false ? '未設定 (任意)' : 'エラー'}
          </span>
        )}
      </div>

      <div className="db-status-card__meta">
        <span>ID: {idMasked || '未設定'}</span>
        {connected && extraInfo}
      </div>

      {properties && properties.length > 0 && (
        <div className="db-status-card__props">
          {properties.map((prop) => (
            <span key={prop} className="db-status-card__prop">
              {prop}
            </span>
          ))}
        </div>
      )}

      {warning && connected && (
        <p className="db-status-card__message db-status-card__message--warning">
          {warning}
        </p>
      )}

      {error && configured !== false && (
        <p className="db-status-card__message db-status-card__message--error">
          {error}
        </p>
      )}
    </div>
  );
}
