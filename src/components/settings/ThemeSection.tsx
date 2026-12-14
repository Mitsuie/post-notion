import { Sun, Moon } from 'lucide-react';
import '../SettingsDrawer.css';

interface ThemeSectionProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function ThemeSection({ theme, onToggleTheme }: ThemeSectionProps) {
  return (
    <section>
      <div className="settings-section__title">
        外観 (Appearance)
      </div>
      <div className="settings-theme__group">
        <button
          type="button"
          onClick={() => theme !== 'light' && onToggleTheme()}
          aria-pressed={theme === 'light'}
          className="settings-theme__option"
        >
          <Sun size={15} className="settings-theme__icon--light" />
          <span>ライト</span>
        </button>

        <button
          type="button"
          onClick={() => theme !== 'dark' && onToggleTheme()}
          aria-pressed={theme === 'dark'}
          className="settings-theme__option"
        >
          <Moon size={15} className="settings-theme__icon--dark" />
          <span>ダーク</span>
        </button>
      </div>
    </section>
  );
}
