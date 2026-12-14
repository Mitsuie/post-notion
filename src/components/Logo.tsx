interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export function Logo({ size = 'md', showText = true }: LogoProps) {
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 42 : 32;

  return (
    <div className={`logo logo--${size}`}>
      {/* テーマに応じたアプリアイコン表示（ライト: icon_light.png / ダーク: icon_dark.png） */}
      <img
        src="/icon_light.png"
        alt="Post-Notion Logo"
        width={iconSize}
        height={iconSize}
        className="logo__img logo-img-light"
      />
      <img
        src="/icon_dark.png"
        alt="Post-Notion Logo"
        width={iconSize}
        height={iconSize}
        className="logo__img logo-img-dark"
      />

      {/* タイトルワードマーク（提案2: メカニカル・モノスペース） */}
      {showText && (
        <span className="logo__wordmark">
          <span className="logo__wordmark-post">Post</span>
          <span className="logo__wordmark-hyphen">-</span>
          <span className="logo__wordmark-notion">Notion</span>
        </span>
      )}
    </div>
  );
}
