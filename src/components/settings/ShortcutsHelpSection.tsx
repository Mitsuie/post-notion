import { Command, Info } from 'lucide-react';
import '../SettingsDrawer.css';

interface ShortcutsHelpSectionProps {
  version?: string;
}

export function ShortcutsHelpSection({ version = `v${__APP_VERSION__}` }: ShortcutsHelpSectionProps) {
  return (
    <section className="settings-shortcuts">
      <div className="settings-shortcuts__heading">
        <Command size={14} className="settings-shortcuts__icon" />
        <span>キーボードショートカット</span>
      </div>
      <div className="settings-shortcuts__list">
        <div className="settings-shortcuts__row">
          <span>投稿の即時送信</span>
          <kbd className="settings-shortcuts__kbd">
            Cmd / Ctrl + Enter
          </kbd>
        </div>
        <div className="settings-shortcuts__row">
          <span>Markdown改行自動継続</span>
          <kbd className="settings-shortcuts__kbd">
            Enter
          </kbd>
        </div>
        <div className="settings-shortcuts__row">
          <span>階層インデント / アウトデント</span>
          <kbd className="settings-shortcuts__kbd">
            Cmd / Ctrl + ] / [
          </kbd>
        </div>
      </div>

      <div className="settings-shortcuts__version">
        <Info size={12} />
        <span>post-notion {version} • Cloudflare Pages + Notion API</span>
      </div>
    </section>
  );
}
