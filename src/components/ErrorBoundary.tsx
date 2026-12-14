import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertOctagon, RefreshCw } from 'lucide-react';
import { clearCacheAndReload, reloadPage } from '../utils/pwa';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary] Uncaught error:', error, errorInfo);
  }

  private handleReload = () => {
    reloadPage();
  };

  private handleClearAndReload = () => {
    clearCacheAndReload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="error-boundary">
          <div className="glass error-boundary__card">
            <div className="error-boundary__icon">
              <AlertOctagon size={32} />
            </div>

            <h2 className="error-boundary__title">
              問題が発生しました
            </h2>
            <p className="error-boundary__message">
              認証セッションが切れたか、予期せぬ通信エラーが発生しました。<br />
              画面を再読み込みして再接続してください。
            </p>

            <div className="error-boundary__actions">
              <button
                type="button"
                onClick={this.handleReload}
                className="error-boundary__reload-btn"
              >
                <RefreshCw size={16} />
                <span>再読み込みする</span>
              </button>

              <button
                type="button"
                onClick={this.handleClearAndReload}
                className="error-boundary__clear-btn"
              >
                <span>キャッシュを初期化して再試行</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
