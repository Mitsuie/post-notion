# Post-Notion (ポスト・ノーション)

> **Notionをバックエンドにした、摩擦ゼロのパーソナルSNS風ナレッジ収集基盤**

Post-Notion は、Notionデータベースをセキュアなデータ保管庫として活用しながら、「思考の断片・アイデア・気づき」をストレスなく連投・収集・閲覧できる極上の操作性を持ったパーソナルWebアプリケーション（PC & モバイルPWA対応）です。

Cloudflare Workers（Static Assets・エッジ実行）およびローカルNode.js環境（WSL/Tailscale連携）の両方に対応するポータブルな設計を採用しています。

---

## 🌟 主な特徴・機能

### 1. 摩擦ゼロの高速連投 & エディタ体験
- **0秒連投**: `Cmd/Ctrl + Enter` で即座に投稿。送信完了を待たずにUIへ即時反映する「楽観的UI更新（Optimistic UI）」により、Notion APIの通信ラグを隠蔽。
- **Markdown記法の自動継続**: リスト（`- `, `* `, `+ `）、番号付きリスト（`1. `）、チェックボックス（`- [ ] `）、引用（`> `）でのEnter改行時にプレフィックスを自動継続。
- **階層インデント**: `Cmd/Ctrl + ]` / `Cmd/Ctrl + [` によるネスト下げ・上げ操作。
- **Notion階層ブロック連携**: 入力されたMarkdownテキストを解析し、Notionデータベースへネイティブな箇条書き・To-Do・引用および階層ネストブロックとして保存。
- **インライン装飾・コードブロック**: `**太字**`・`*斜体*`・`` `コード` ``・`~~取り消し線~~`・`[リンク](https://...)` をNotionの装飾付きテキストに、` ``` ` で囲んだ範囲をコードブロック（言語指定対応）に、`---` を区切り線に変換。

### 2. タイムライン & Notion風多機能フィルター
- **高速閲覧**: TanStack Queryによるクライアントキャッシュにより、2回目以降の表示は0秒で描画。
- **Notion風フィルターUI**:
  - 作成日フィルター（直近30日間、今日、直近7日、カレンダー範囲指定）。
  - タグ複数選択フィルター（OR条件絞り込み、縦スクロール対応チェックリスト）。
  - 適用中フィルターチップの常時表示とワンクリック解除。
- **キーワード検索**: タイトルの部分一致検索。日付・タグ・並び順と同じくNotion側で絞り込むため、未読み込みの投稿も検索対象。
- **さらに読み込む & 自動再取得**: 投稿一覧をページ単位で取得し、アプリへのフォーカス復帰時に最新状態へ自動更新。
- **スマート日時表示**: 当年の投稿は月日・時刻のみ（例: `09/25 15:30`）、前年以前は西暦付き（例: `2025/12/31 23:59`）で簡潔表示。ホバー/タップで完全な日時をツールチップ表示。
- **ピン留め固定**: 重要メモの上部固定表示（`Pinned` プロパティ連携）。
- **タイトル編集・削除**: 各カードの「…」メニューから、投稿後のタイトル修正と削除（Notionのゴミ箱へ移動）が可能。

### 3. スレッド・返信（Notion Comments API連携）
- 各カードからインラインでスレッドを展開。Notion公式のコメント機能と完全同期。

### 4. 日報データベース（`DB_日報`）自動リレーション連携
- 投稿時に「日報に紐付ける」を有効にすると、Notion上の `DB_日報` から当日の日報ページを自動検索し、リレーションを自動付与。日報側からもその日に投下したメモ一覧を一元把握可能。

### 5. PWA & モバイル最適化
- iOS PWA（ホーム画面追加時）のDynamic Islandやホームバー領域を考慮したセーフエリア（Safe Area Insets）最適化。
- モバイル・デスクトップ両対応のレスポンシブデザイン。

### 6. 設定メニュー & Notion接続ヘルスチェック
- ヘッダーのハンバーガーメニューから開くスライドドロワーUI。
- ライトモード（☀️）/ ダークモード（🌙）の即時切り替え。未設定の間はOSのカラースキームに追従。
- バックエンドの疎通診断（APIキー、Posts DB、Tags DB、日報DBの接続状況・登録件数・プロパティ確認）。
- アプリ内キャッシュの強制クリア＆Notion最新状態再同期。

### 7. Cloudflare Access 認証失効時の白画面防止 & 0秒復旧機構
- **Service Worker Network-First**: ページ初回読み込みや PWA 起動時の HTML ナビゲーションを Network-First で処理。セッション失効時はキャッシュを先行返却せず、Cloudflare Access の認証画面へ直接誘導することで、JavaScript 構文エラーによる白画面（Blank Screen）を根絶。
- **React 起動前インラインフェイルセーフ**: アセット通信エラーやスクリプト構文エラー、起動遅延（3.5秒）を検知した場合、React に依存しないインラインフェイルセーフ UI が浮き上がり、「再ログイン（再読み込み）」および「キャッシュ初期化」を支援。
- **操作中セッション失効モーダル**: アプリ操作中のセッション失効（401 / 403 / HTML 返却 / CORS 遮断）を共通 `apiClient` が検知し、作業を中断させずにワンタップで再認証へ誘導。
- **最上位 ErrorBoundary**: React コンポーネントツリー全体をエラー境界で保護し、予期せぬ描画時クラッシュをトラップ。

### 8. エディタの下書き自動退避 & 復元
- **自動ローカル保護**: 入力中のタイトル、本文、タグ、日報紐付け設定を `localStorage` へ自動同期。
- **安全な復元**: セッション切れによる再認証後や、ブラウザ・PWA の予期せぬ終了・リロード時でも直前の入力状態を完全復元。投稿送信完了時にのみ安全にクリア。

---

## 🛠️ 技術スタック

| レイヤー | 技術 | 用途 |
| :--- | :--- | :--- |
| **フロントエンド** | React 19, TypeScript, Vite 8 | SPAクライアント |
| **状態・キャッシュ** | TanStack Query (React Query) v5 | 楽観的更新、非同期データキャッシュ・永続化 |
| **耐障害性・PWA** | Service Worker, CacheStorage | Network-First ナビゲーション、インラインフェイルセーフ |
| **UI・アイコン** | Vanilla CSS, Lucide React | インダストリアルモノトーンデザイン、アイコン |
| **BFF / API層** | Hono v4 | Web標準準拠の軽量高速APIフレームワーク（任意 Access JWT 検証対応） |
| **Notion連携** | `@notionhq/client` v5（Notion API `2026-03-11` / `in_trash` 対応）, `notion-to-md` | Notion公式SDK（データソースAPI）、ブロックMarkdown相互変換 |
| **サーバー (Node.js)**| `@hono/node-server`, `dotenv`, `tsx` | スタンドアロン実行・ローカル配信 |
| **ホスティング (本番)**| Cloudflare Workers（Static Assets + Workers Logs） | エッジサーバーレスホスティング (手法A) |
| **テスト・品質管理** | Vitest, Testing Library, ESLint v10, TypeScript Project References, GitHub Actions | 単体・UI結合テスト、静的解析、型境界分離、CI 自動検証 |
| **閉域網公開 (将来)** | Tailscale (`tailscale serve`) | 自宅WSLセルフホスト・認証なし0秒起動 (手法B) |

---

## 📁 リポジトリの構成要素

フロントエンド（SPA）と共通BFF（Hono）を単一リポジトリで管理するポータブルモノレポ構成です。

```text
post-notion/
├── src/                        # フロントエンド (React + TypeScript + Vite)
│   ├── components/             # UIコンポーネント
│   │   ├── settings/           # 設定ドロワー内セクション (ConnectionStatusSection, PreferencesSection, ShortcutsHelpSection, SyncSection, ThemeSection)
│   │   ├── ConfirmDialog.tsx   # ネイティブ <dialog> ベースの投稿削除確認モーダル (ConfirmDialog.css)
│   │   ├── SettingsDrawer.tsx  # 設定ドロワー (SettingsDrawer.css)
│   │   ├── SessionExpiredModal.tsx # セッション失効モーダル (SessionExpiredModal.css)
│   │   └── ...                 # Timeline, InputBar, PostCard, PostComments, PostActionsMenu, MarkdownView, TimelineFilterModal, TagPicker, Toast, ErrorBoundary 等
│   ├── hooks/                  # TanStack Query / カスタムフック (useAppConfig, usePosts, useDraft, useTimelineFilter, useSystemStatus, useUserPreferences 等)
│   ├── types/                  # クライアント側型定義 (shared/types.ts の再エクスポート)
│   ├── utils/                  # apiClient, postsCache, queryPersist, storage (localStorage集約), pwa, postErrors, 日時フォーマッター等
│   ├── index.css               # 共通スタイルシート (テーマ変数・コンポーネントクラス集約)
│   ├── App.tsx                 # アプリケーションルート (セッション失効モーダル・削除確認ダイアログ連携)
│   └── main.tsx                # エントリーポイント (ErrorBoundary・Query永続化配置)
├── shared/                     # フロントエンド・BFF 共有定義
│   └── types.ts                # API 契約型定義 (PostItem, TagItem, CommentItem, StatusData, AppConfigResponse 等)
├── api/                        # 共通BFFロジック (Hono)
│   ├── middleware/
│   │   └── cfAccess.ts         # Cloudflare Access JWT (Cf-Access-Jwt-Assertion) 任意検証ミドルウェア
│   ├── routes/
│   │   ├── config.ts           # GET: 起動時設定フラグ取得 (タグDB・日報DB設定有無)
│   │   ├── posts.ts            # GET: タイムライン取得 / POST: 投稿作成 / PATCH: ピン留め・タイトル編集・ゴミ箱移動 / コメントCRUD
│   │   ├── tags.ts             # GET: タグ管理DBからの一覧取得
│   │   └── status.ts           # GET: Notion接続疎通診断 (ヘルスチェック)
│   ├── utils/                  # 純粋関数・共通処理 (Markdown↔Notion変換, rich_text分割, スキーマキャッシュ, limits.ts, 入力検証等)
│   ├── app.ts                  # Honoアプリケーション本体 (CSRF・セキュリティヘッダー・/api/* CSP・Access JWT検証・ルーティング)
│   ├── notion.ts               # Notion SDKクライアント初期化 (2026-03-11)・環境変数バリデーション
│   └── types.ts                # バックエンド・環境変数バインディング型定義
├── worker/                     # 【Cloudflare Workers (Static Assets) 用】
│   └── index.ts                # Honoアプリを Workers エントリポイントとしてエクスポート
├── server/                     # 【Node.js スタンドアロン実行用】
│   └── index.ts                # dist/静的配信 (CSP計算・付与) + Hono APIマウント (Port 3000)
├── scripts/                    # ビルド・検証スクリプト
│   ├── csp.ts                  # dist/index.html のインラインスクリプトハッシュ算出・CSP生成・_headers更新
│   └── test-connection.ts      # Notion接続確認スクリプト
├── public/                     # Service Worker (sw.js), _headers, PWAマニフェスト、アプリアイコン
├── index.html                  # HTMLテンプレート (起動前インラインフェイルセーフUI内蔵)
├── eslint.config.js            # ESLint v10 設定
├── package.json
├── tsconfig.json               # TypeScript Project References ルート (tsconfig.app.json / tsconfig.api.json / tsconfig.node.json)
├── vite.config.ts              # Vite 8 設定 (ビルド時 dist/_headers へ CSP 注入)
└── wrangler.toml               # Cloudflare Workers 設定ファイル (Static Assets + Workers Logs)
```

---

## 🚀 クローン後のセットアップ手順

### 1. 前提条件
- **Node.js**: v22.12.0 以上（Cloudflare Workers のビルドと CI は、リポジトリ直下の `.node-version` でパッチ版まで固定。Node.js のセキュリティリリースが出たら更新する）
- **npm**: v10.0.0 以上
- **Notion アカウント**: 内部インテグレーション作成権限

---

### 2. リポジトリのクローンと依存パッケージのインストール

```bash
git clone https://github.com/Mitsuie/post-notion.git
cd post-notion
npm install
```

---

### 3. Notion 側の準備

#### (1) 内部インテグレーションの作成
1. [Notion Developers: My integrations](https://www.notion.so/my-integrations) にアクセスします。
2. **「新しいインテグレーション」** を作成し、名前（例: `post-notion`）を設定します。
3. 以下のケーパビリティ（権限）を有効にします：
   - コンテンツの読み取り / 更新 / 挿入
   - コメントの読み取り / 挿入
4. 発行された **「内部インテグレーションシークレット」**（`ntn_...` または `secret_...`）を控えます。

#### (2) バックエンド用データベースの準備
Notion 上に以下のデータベースを作成し、右上の「...」メニュー →「コネクトの追加」から、作成したインテグレーション（`post-notion`）を追加してアクセス権を付与します。

1. **Posts データベース（投稿保存用・必須）**:
   - `タイトル` (Title): タイトル / 要約
   - `作成日時` (Created Time): 自動生成
   - `作成者` (Created By): 自動生成
   - `タグ` (Relation): タグ管理データベースへのリレーション（任意）
   - `ピン止め` (Checkbox): 上部固定フラグ
   - `コメント追加回数` (Number): コメント件数キャッシュ用
   - `DB_日報` (Relation): 日報データベースへのリレーション（任意）
   - `日報日付` (Date): 投稿日（任意）
2. **タグ管理データベース（タグマスタ・オプション / 任意）**:
   - `名前` (Title): タグ名称（例: `01_Notion`, `02_開発`, `03_読書メモ`）
   - `Posts` (Relation): Postsデータベースへの逆リレーション
3. **日報データベース（日報自動連携用・オプション / 任意）**:
   - `日付` (Date): 日報の日付
   - `名前` (Title): 日報タイトル

各データベースのURLから **32桁の英数字（データベースID）** を控えます。
（例: `https://www.notion.so/myworkspace/<32桁のID>?v=...`）

---

### 4. 環境変数の設定

プロジェクトルートに環境変数ファイルを作成します。  
本プロジェクトでは、Cloudflare ローカル開発用の `.dev.vars` または標準の `.env` のどちらでも動作します（`.env.example` をコピーして作成可能）。

```bash
cp .env.example .dev.vars
```

> [!NOTE]
> `.env` と `.dev.vars` の両方がある場合、Node.js サーバー（`npm run serve` / `npm run server:dev`）は **`.env` のみ**を読み込み、`.dev.vars` は読まれません。`npm run worker:dev`（`wrangler dev`）は `.dev.vars` を使用します。どちらか一方に統一することを推奨します。

`.dev.vars`（または `.env`）を開き、控えた値を入力します：

```env
# Notion インテグレーションシークレット
NOTION_API_KEY="ntn_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"

# 投稿データベースID (必須 / 32桁の英数字)
NOTION_POSTS_DATABASE_ID="xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"

# タグ管理データベースID (任意 / 32桁の英数字)
NOTION_TAGS_DATABASE_ID="xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"

# タグの選択上限 (任意 / タグのリレーションを1件に制限している場合は 1 を指定。未指定時は無制限)
NOTION_TAGS_LIMIT=""

# 日報データベースID (任意 / 日報連携機能を使用する場合)
NOTION_DAILY_REPORT_DATABASE_ID="xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"

# (任意) BFF 側 Cloudflare Access JWT 検証用。両方未設定ならスキップ（ローカル / Tailscale 向け）
# CF_ACCESS_TEAM_DOMAIN="your-team.cloudflareaccess.com"
# CF_ACCESS_AUD="your-access-application-aud-tag"
```

> [!IMPORTANT]
> **`CF_ACCESS_TEAM_DOMAIN` と `CF_ACCESS_AUD` について**:
> - **両方未設定の場合**: BFF 側の JWT 検証は自動的にスキップされます（ローカル開発や Tailscale 閉域網運用向けの互換動作）。
> - **両方設定した場合**: `api/middleware/cfAccess.ts` がリクエストヘッダの `Cf-Access-Jwt-Assertion`（RS256 署名・`iss`・`aud`・`exp`・`nbf`）を検証します。
> - **片方のみ設定した場合**: 設定不備による認証バイパスを防ぐため fail-closed で動作し、`/api/*` がすべて `500` エラーを返します。必ず両方設定するか、両方未設定にしてください。

> [!CAUTION]
> `.dev.vars` および `.env` には機密情報が含まれるため、絶対に Git コミットしないでください（`.gitignore` に登録済みです）。

---

### 5. ローカル起動・開発

目的に応じて以下のコマンドを使用します：

#### A. フロントエンド高速開発（Vite）
```bash
npm run server:dev  # 別ターミナルで API サーバー（Port 3000）を起動
npm run dev
```
- `http://localhost:5173` で起動します。`/api` へのリクエストは Vite のプロキシで `http://127.0.0.1:3000` に転送されるため、`npm run server:dev` と併用すると UI をホットリロードしながら API を利用できます。
- 既定ではループバックのみで待ち受けます。スマートフォン実機などから LAN 経由で確認する場合のみ、`VITE_HOST=1 npm run dev` と指定します。

#### B. Cloudflare Workers 互換ローカル実行（推奨）
Cloudflare Workers（Static Assets + `worker/index.ts`）を含めたフルスタック環境をローカルでシミュレートします。
```bash
npm run build
npm run worker:dev
```
- `http://localhost:8787` で起動します。
- `.dev.vars` の値が Worker の環境変数バインディングに自動設定されます。

#### C. Node.js スタンドアロンサーバー実行
Cloudflare を介さず、Node.js サーバー単体で静的配信および API を稼働させます。
```bash
npm run serve
```
- フロントエンドのビルド（`npm run build`）と Node サーバー（`server/index.ts`）の起動を一括実行します。
- `http://127.0.0.1:3000` で起動します（既定ではループバックのみで待ち受け、他の端末からは接続できません）。
- スマートフォン実機などから LAN 経由で確認する場合のみ、シェルで `HOST=0.0.0.0 npm run serve` と指定します。`HOST` は `.env` に書いても反映されません。

#### D. テスト・品質チェック（Vitest / ESLint / TypeScript）
```bash
npm test            # 1回実行
npm run test:watch  # ファイル変更を監視して再実行
npm run lint        # ESLint 静的解析
npm run typecheck   # TypeScript 型チェック（Project References）
```
- テストは対象ファイルと同じ階層に `*.test.ts` / `*.test.tsx` として配置します（`src/`・`api/`・`worker/`・`scripts/` が対象）。
- Pull Request 作成時と `main` への push 時に、GitHub Actions（`.github/workflows/ci.yml`）で依存脆弱性監査・型チェック・Lint・テスト・ビルドが実行されます。

---

### 6. 動作確認

ブラウザでアクセス後、右上の設定メニュー（三本線アイコン）を開き、**「Notion接続診断」** を確認します。
- Posts DB、Tags DB、日報DBの疎通状況がグリーン（接続中）になっていればセットアップ完了です！

---

## 🌐 本番デプロイ（Cloudflare Workers）

本プロジェクトは **Cloudflare Workers（Static Assets + Workers Logs）** に最適化されています（`wrangler.toml` 参照）。

1. [Cloudflare ダッシュボード](https://dash.cloudflare.com/) にログインし、左メニューから **Workers & Pages** > **Create application** > **Workers**（**Import a repository** / **Continue with GitHub**）を選択します。
2. 本リポジトリ（`post-notion`）と Production branch（`main`）を選択します。
3. **Build configuration（Workers Builds）** を入力します：
   - **Build command**: `npm run build`（`tsc -b && vite build` が実行され、CSP 注入済みの `dist/_headers` を含む `./dist` が生成されます）
   - **Deploy command**: `npx wrangler deploy`（`wrangler.toml` を読み込み、`worker/index.ts` と `./dist` の Static Assets をデプロイします）
   - **Root directory**: リポジトリルート（未指定または `/`）
4. **環境変数・シークレットの追加**:
   - **Workers & Pages** > 作成した Worker（`post-notion`）> **Settings** > **Variables and Secrets**（Runtime）にて、`.dev.vars` に設定したキー（`NOTION_API_KEY`, `NOTION_POSTS_DATABASE_ID` 等。機密値は **Secret** 型）を登録します（CLI の `npx wrangler secret put <変数名>` でも登録可能）。
   - BFF 側でも Cloudflare Access JWT を多層検証する場合は、`CF_ACCESS_TEAM_DOMAIN` と `CF_ACCESS_AUD` を両方登録します。
   - **Preview deployments** を利用する場合は、Preview から本番 Notion DB を誤操作しないよう **Previews Base** 側の環境変数を分離（検証用 DB 指定または未設定）することを推奨します。
5. **Workers Logs（Observability）の確認**:
   - `wrangler.toml` で `[observability] enabled = true` および `upload_source_maps = true` を有効化しています。デプロイ後、Worker の **Observability** タブ（または `npx wrangler tail`）から `/api/*` の実行ログやソースマップ適用済みエラーを確認できます。
6. デプロイ完了後、発行された `https://<worker-name>.<subdomain>.workers.dev`（または設定したカスタムドメイン）からアクセス可能になります。

> [!WARNING]
> **本番 `workers.dev` URL および Preview URL も Access で保護してください。**  
> Workers はカスタムドメインとは別に `https://<worker-name>.<subdomain>.workers.dev` やブランチ／バージョンごとの Preview URL（`*.workers.dev`）を発行します。カスタムドメインだけを Access の対象にしていると、`workers.dev` の `/api/*` から認証なしで Notion を読み書きできてしまいます。
>
> 1. Worker の **Settings** > **Domains & Routes** で `workers.dev`（および Preview URLs）の **Enable Cloudflare Access** を有効化し、許可ポリシーを設定します（カスタムドメインのみで運用する場合は `workers.dev` ルートを Disable することも可能です）。
> 2. シークレットウィンドウで本番 URL・`workers.dev` URL・Preview URL の `/api/posts` を開き、Access のログイン画面に遷移（または遮断）されることを確認します。
> 3. Preview で実データを使った確認をしない場合は、Previews Base の環境変数から Notion のシークレットを外してください。

---

## 🔐 Cloudflare Zero Trust (Access) 連携設定ガイド

Post-Notion を個人専用のプライベートツールとしてセキュアに運用するため、**Cloudflare Zero Trust (Access)** によるアクセス制御を導入することを推奨します。  
本プロジェクトでは、モバイル PWA での快適性を追求した **「GitHub OAuth 連携 + 端末生体認証 (Passkeys)」** に最適化されています。

### 1. 設計思想とメリット
- **摩擦ゼロ（0秒）ログイン**: 普段お使いのブラウザで GitHub にログイン済みであれば、［GitHub］ボタンをワンタップするだけで認証を通過します。
- **生体認証 (Passkeys)**: お使いの GitHub アカウント側で Passkeys（Touch ID / Face ID / Windows Hello）を有効にしておくことで、端末ネイティブの生体認証をそのまま活用できます。
- **長期セッション**: セッション期間を 1 ヶ月に設定することで、毎日の煩雑なログイン要求を排除します。

---

### 2. GitHub OAuth App の作成
1. GitHub の [Settings > Developer Settings > OAuth Apps](https://github.com/settings/developers) を開きます。
2. **「New OAuth App」** をクリック：
   - **Application name**: `post-notion-auth`（任意）
   - **Homepage URL**: `https://<your-team-name>.cloudflareaccess.com`
   - **Authorization callback URL**: `https://<your-team-name>.cloudflareaccess.com/cdn-cgi/access/callback`
3. 作成後、**「Client ID」** を控え、**「Generate a new client secret」** から **「Client Secret」** を発行・控えます。

---

### 3. Cloudflare Zero Trust への IdP 登録
1. [Cloudflare Zero Trust ダッシュボード](https://one.dash.cloudflare.com/) にアクセスします。
2. 左メニューの **`Integrations`（統合） > `Identity providers`（ID プロバイダー）** を開きます。
3. **「Add provider」** をクリックし、**「GitHub」** を選択します。
4. 控えた `Client ID` と `Client Secret` を入力し、**「Save」** をクリックします。

---

### 4. Access Application の設定
1. 左メニューの **`Access controls` > `Applications`** を開き、デプロイした Workers のドメイン（カスタムドメインおよび `workers.dev`）を対象とするアプリケーションを選択（または新規追加）します。
2. **Overview / Policies**:
   - ポリシーのルール設定にて、**Action**: `Allow`、**Selector**: `Emails` を選択し、許可するご自身のメールアドレスを入力します。
3. **Session Duration**:
   - アプリケーション設定の Session Duration を **`1 month`**（または `7 days`）に設定します。
4. **CORS Settings (OPTIONS リクエストの許可)**:
   - アプリケーション設定の **CORS Settings** を有効化します。
   - API へのプリフライト通信（`OPTIONS`）が Access によって未認証ブロックされるのを防ぎます。
5. **（任意）BFF 側での Access JWT 検証の有効化**:
   - アプリケーション設定画面に表示される **Application Audience (AUD) Tag** とご自身のチームドメイン（`<your-team-name>.cloudflareaccess.com`）を、Worker の環境変数 `CF_ACCESS_AUD` / `CF_ACCESS_TEAM_DOMAIN` に設定すると、エッジ（Access）に加えて BFF（Hono）側でも `Cf-Access-Jwt-Assertion` の署名・クレーム検証が行われます。

---

## 🌿 開発ワークフロー（ブランチ運用）

本プロジェクトでは **GitHub Flow** を採用しています。

- **本番ブランチ**: `main`（直接 push 禁止、PR 経由でマージ）
- **作業ブランチ**: `feat/*`, `fix/*`, `chore/*`, `docs/*`, `refactor/*`
- **コミットメッセージ**: Conventional Commits（`feat:`, `fix:`, `chore:`, `refactor:` 等）

---

## 📜 ライセンス

本プロジェクトは [MIT License](LICENSE) の下で公開されています。  
詳細は [LICENSE](LICENSE) ファイルをご参照ください。
