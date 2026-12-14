import type { CSSProperties } from 'react';
import './SettingsDrawer.css';

export interface ToggleSwitchProps {
  checked: boolean;
  disabled?: boolean;
  activeColor: string;
  onChange: (checked: boolean) => void;
  title?: string;
  ariaLabel: string;
  theme: 'light' | 'dark';
}

/**
 * 視認性と操作性に優れたiOSスタイルの汎用トグルスイッチ
 */
export function ToggleSwitch({
  checked,
  disabled = false,
  activeColor,
  onChange,
  title,
  ariaLabel,
  theme,
}: ToggleSwitchProps) {
  const classNames = [
    'toggle-switch',
    theme === 'dark' ? 'is-dark' : '',
    checked ? 'is-checked' : '',
    disabled ? 'is-disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      title={title}
      onClick={() => !disabled && onChange(!checked)}
      className={classNames}
      style={{ '--toggle-active-color': activeColor } as CSSProperties}
    >
      <span className="toggle-switch__thumb" />
    </button>
  );
}
