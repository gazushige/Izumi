# API リファレンス

本書は、現在このリポジトリに実装されている API エンドポイントの仕様をまとめた手動管理のリファレンスである。  
実装上の正はコード（主に `src/server/index.ts` と `src/server/api/**`, `src/server/admin/**`）であり、差異がある場合はコードを優先して本書を更新する。

- 対象: Hono で実装された HTTP/JSON API
- ベース URL: 同一オリジン（例: `https://<host>`）
- 日時: 特記なき限り epoch ms（UTC 基準のミリ秒整数）。ISO 文字列を返す箇所は個別に明記する。

---

## 共通仕様

### レスポンス形式

API により形式が2系統ある（現状の実装差）。

| 系統 | 成功時 | 失敗時 | 主な対象 |
|---|---|---|---|
| v1 API（統一 envelope） | `{ "success": true, "data": ... }` | `{ "success": false, "error": { "code": "...", "message": "..." } }` | `/api/v1/client/*`, `/api/v1/server/*` |
| 管理 API（個別形式） | `{ "success": true, ... }` または `{ "users": [...] }` など | `{ "error": "..." }` または `{ "success": false, "error": "..." }` | `/api/admin/*` |

- v1 のエラーコード: `INVALID_REQUEST` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `INTERNAL_ERROR` (500)
- 管理 API の一部（support 管理）は `zod` エラーメッセージを `error` に返す。

### 共通レスポンスヘッダー

- `Content-Type: application/json`（Hono の `c.json()` による既定）
- CORS / 独自セキュリティヘッダーは本実装では明示設定していない。

### 認証方式

| 方式 | ヘッダー / 手段 | 用途 |
|---|---|---|
| ゲームプレイヤー JWT (Bearer) | `Authorization: Bearer <token>` | プレイヤー本人を特定する v1 クライアント API |
| タイトル API キー | `x-api-key: <secretKey>` | タイトル単位のクライアント/サーバー呼び出し認証 |
| 管理者セッション (Cookie) | Better Auth のセッション Cookie（同一オリジン） | `/api/admin/*` |
| Better Auth | `/api/auth/*`（Better Auth 標準） | セッション発行・管理 |

#### ゲームプレイヤー JWT
- `POST /api/v1/client/signup` / `signin` / `create_player` が発行する HS256 JWT。
- ペイロード: `sub`(Better Auth user id), `playerId`, `titleId`, `sid`(Better Auth session token), `iat`, `exp`。
- 有効期限は Better Auth セッションの有効期限に合わせる（取得できない場合は 7 日）。
- 検証: 署名（`BETTER_AUTH_SECRET`）と `exp` を検証し、必須クレームの型を確認する。

#### タイトル API キー（x-api-key）
- タイトルの `api_keys` に 1 件以上キーが設定されている場合のみ必須。未設定のタイトルは API キー検証をスキップする。
- クライアント系（`accounts.ts` / `player.ts` / `support.ts` / `title.ts`）: `api_keys` JSON 配列の `secretKey` 一致 + `expiry`（`YYYY-MM-DD`、当日 UTC 末尾まで有効）未超過で判定。平文比較。
- サーバー系（`userdata-server.ts`）: `secretKey` と照合するが、比較は SHA-256 ハッシュ化したうえで `crypto.subtle.timingSafeEqual` を用いる。`expiresAt`（数値 ms）で期限判定。設定 JSON が壊れている場合は `500 INTERNAL_ERROR` を返す（フェイルクローズ）。

> 注意: クライアント系とサーバー系で API キー設定の解釈（`expiry` 文字列 vs `expiresAt` 数値、比較方式）が異なる。現状実装の差として把握すること。

### エンドポイント一覧（概要）

各エンドポイントのパスをクリックすると詳細へ移動します。

| 分野 | メソッド | パス | 認証 | 概要 |
|---|---|---|---|---|
| システム | GET | [`/api/health`](#get-api-health) | なし | ヘルスチェック |
| 認証(Better Auth) | GET/POST | [`/api/auth/*`](#get-post-api-auth) | Better Auth | 認証ハンドラー委譲 |
| クライアント認証 | POST | [`/api/v1/client/signup`](#post-api-v1-client-signup) | x-api-key(条件付き) | 匿名(CustomID)アカウント作成 |
| クライアント認証 | POST | [`/api/v1/client/signin`](#post-api-v1-client-signin) | x-api-key(条件付き) | CustomID ログイン |
| プレイヤー | POST | [`/api/v1/client/get_player_info`](#post-api-v1-client-get-player-info) | Bearer + x-api-key(条件付き) | 自分のプレイヤー情報取得 |
| プレイヤー | POST | [`/api/v1/client/create_player`](#post-api-v1-client-create-player) | Bearer + x-api-key(条件付き) | 同一タイトル内にプレイヤー追加作成 |
| プレイヤー | POST | [`/api/v1/client/delete_player`](#post-api-v1-client-delete-player) | Bearer + x-api-key(条件付き) | プレイヤーのソフトデリート |
| フレンド | POST | [`/api/v1/client/friend_application`](#post-api-v1-client-friend-application) | Bearer + x-api-key(条件付き) | フレンド申請 |
| フレンド | POST | [`/api/v1/client/friend_approval`](#post-api-v1-client-friend-approval) | Bearer + x-api-key(条件付き) | フレンド申請承認 |
| ユーザーデータ | GET | [`/api/v1/client/userdata`](#get-api-v1-client-userdata) | Bearer | 自分の UserData 取得 |
| ユーザーデータ | POST | [`/api/v1/client/userdata`](#post-api-v1-client-userdata) | Bearer | 自分の UserData 書き込み |
| ユーザーデータ | GET | [`/api/v1/client/readonly`](#get-api-v1-client-readonly) | Bearer | 自分の UserData 取得（読み取り用） |
| タイトルデータ | GET | [`/api/v1/client/titledata`](#get-api-v1-client-titledata) | Bearer | TitleData 取得 |
| タイトルデータ | GET | [`/api/v1/client/title_readonly`](#get-api-v1-client-title-readonly) | Bearer | TitleData 取得（読み取り用） |
| サポート | POST | [`/api/v1/client/support/tickets`](#post-api-v1-client-support-tickets) | Bearer + x-api-key(条件付き) | 問い合わせ作成 |
| サポート | POST | [`/api/v1/client/support/reports`](#post-api-v1-client-support-reports) | Bearer + x-api-key(条件付き) | プレイヤー通報 |
| サポート | POST | [`/api/v1/client/support/feedback`](#post-api-v1-client-support-feedback) | Bearer + x-api-key(条件付き) | フィードバック送信 |
| ガチャ | POST | [`/api/v1/client/draw_lottery`](#post-api-v1-client-draw-lottery) | Bearer（playerAuth） | ガチャ抽選実行 |
| タイトル公開 | GET | [`/api/v1/client/titles/:titleId/game-date`](#get-api-v1-client-titles-titleid-game-date) | x-api-key(条件付き) | ゲーム内日付取得 |
| サーバー(UserData) | GET | [`/api/v1/server/userdata`](#get-api-v1-server-userdata) | x-api-key(条件付き) | UserData 取得（サーバー権限） |
| サーバー(UserData) | POST | [`/api/v1/server/userdata`](#post-api-v1-server-userdata) | x-api-key(条件付き) | UserData upsert（Server書込） |
| サーバー(UserData) | POST | [`/api/v1/server/readonly`](#post-api-v1-server-readonly) | x-api-key(条件付き) | UserData upsert（Public/Server） |
| サーバー(UserData) | GET | [`/api/v1/server/internal`](#get-api-v1-server-internal) | x-api-key(条件付き) | UserData 取得（Internal含む） |
| サーバー(UserData) | POST | [`/api/v1/server/internal`](#post-api-v1-server-internal) | x-api-key(条件付き) | UserData upsert（Internal/Server） |
| サーバー(TitleData) | GET | [`/api/v1/server/titledata`](#get-api-v1-server-titledata) | x-api-key(条件付き) | TitleData 取得 |
| サーバー(TitleData) | POST | [`/api/v1/server/titledata`](#post-api-v1-server-titledata) | x-api-key(条件付き) | TitleData upsert |
| サーバー(TitleData) | POST | [`/api/v1/server/title_readonly`](#post-api-v1-server-title-readonly) | x-api-key(条件付き) | TitleData upsert（Public） |
| サーバー(TitleData) | GET | [`/api/v1/server/title_internal`](#get-api-v1-server-title-internal) | x-api-key(条件付き) | TitleData 取得（Internal含む） |
| サーバー(TitleData) | POST | [`/api/v1/server/title_internal`](#post-api-v1-server-title-internal) | x-api-key(条件付き) | TitleData upsert（Internal） |
| 管理 | GET | [`/api/admin/config`](#get-api-admin-config) | 管理者セッション + 権限 | 管理向け設定取得 |
| 管理 | GET | [`/api/admin/dashboard`](#get-api-admin-dashboard) | 管理者セッション + 権限 | ダッシュボード疎通 |
| 管理 | POST | [`/api/admin/contents`](#post-api-admin-contents) | 管理者セッション + 権限 | コンテンツ作成（プレースホルダ） |
| 管理 | PUT | [`/api/admin/system`](#put-api-admin-system) | 管理者セッション + 権限 | システム更新（プレースホルダ） |
| 管理 | GET | [`/api/admin/users`](#get-api-admin-users) | 管理者セッション + 権限 | 管理ユーザー一覧 |
| 管理 | PUT | [`/api/admin/users/:id/role`](#put-api-admin-users-id-role) | 管理者セッション + 権限 | ユーザーロール変更 |
| 管理 | POST | [`/api/admin/users/:id/soft-delete`](#post-api-admin-users-id-soft-delete) | 管理者セッション + 権限 | ユーザー無効化（ソフトデリート） |
| 管理 | POST | [`/api/admin/users/:id/restore`](#post-api-admin-users-id-restore) | 管理者セッション + 権限 | ユーザー復元 |
| 管理 | DELETE | [`/api/admin/users/:id`](#delete-api-admin-users-id) | 管理者セッション + 権限 | ユーザー物理削除 |
| 管理(タイトル) | GET | [`/api/admin/titles`](#get-api-admin-titles) | 管理者セッション + 権限 | タイトル一覧 |
| 管理(タイトル) | POST | [`/api/admin/titles`](#post-api-admin-titles) | 管理者セッション + 権限 | タイトル作成 |
| 管理(タイトル) | PUT | [`/api/admin/titles/:id`](#put-api-admin-titles-id) | 管理者セッション + 権限 | タイトル更新 |
| 管理(タイトル) | DELETE | [`/api/admin/titles/:id`](#delete-api-admin-titles-id) | 管理者セッション + 権限 | タイトル削除（rootのみ） |
| 管理(グループ) | GET | [`/api/admin/groups/:titleId`](#get-api-admin-groups-titleid) | 管理者セッション + 権限 | ギルド一覧取得 |
| 管理(グループ) | DELETE | [`/api/admin/groups/:groupId`](#delete-api-admin-groups-groupid) | 管理者セッション + 権限 | ギルド削除 |
| 管理(グループ) | DELETE | [`/api/admin/groups/posts/:postId`](#delete-api-admin-groups-posts-postid) | 管理者セッション + 権限 | 掲示板スレッド削除 |
| 管理(グループ) | DELETE | [`/api/admin/groups/replies/:replyId`](#delete-api-admin-groups-replies-replyid) | 管理者セッション + 権限 | 掲示板返信削除 |
| 管理(プレイヤー) | GET | [`/api/admin/players/:titleId`](#get-api-admin-players-titleid) | 管理者セッション + 権限 | タイトル内プレイヤー一覧 |
| 管理(プレイヤー) | GET | [`/api/admin/players/:playerId/friends`](#get-api-admin-players-playerid-friends) | 管理者セッション + 権限 | プレイヤーのフレンド関係一覧 |
| 管理(プレイヤー) | PUT | [`/api/admin/players/:playerId/status`](#put-api-admin-players-playerid-status) | 管理者セッション + 権限 | プレイヤー状態変更 |
| 管理(プレイヤー) | DELETE | [`/api/admin/players/:playerId`](#delete-api-admin-players-playerid) | 管理者セッション + 権限 | プレイヤー物理削除（rootのみ） |
| 管理(マスタ) | GET | [`/api/admin/master/items/:titleId`](#get-api-admin-master-items-titleid) | 管理者セッション + 権限 | アイテム定義一覧 |
| 管理(マスタ) | POST | [`/api/admin/master/items/:titleId`](#post-api-admin-master-items-titleid) | 管理者セッション + 権限 | アイテム定義作成 |
| 管理(マスタ) | PUT | [`/api/admin/master/items/:id`](#put-api-admin-master-items-id) | 管理者セッション + 権限 | アイテム定義更新 |
| 管理(マスタ) | DELETE | [`/api/admin/master/items/:id`](#delete-api-admin-master-items-id) | 管理者セッション + 権限 | アイテム定義削除 |
| 管理(バンドル) | GET | [`/api/admin/bundles/:titleId`](#get-api-admin-bundles-titleid) | 管理者セッション + 権限 | バンドル一覧 |
| 管理(バンドル) | POST | [`/api/admin/bundles/:titleId`](#post-api-admin-bundles-titleid) | 管理者セッション + 権限 | バンドル作成 |
| 管理(バンドル) | PUT | [`/api/admin/bundles/:id`](#put-api-admin-bundles-id) | 管理者セッション + 権限 | バンドル更新 |
| 管理(バンドル) | DELETE | [`/api/admin/bundles/:id`](#delete-api-admin-bundles-id) | 管理者セッション + 権限 | バンドル削除 |
| 管理(レベル) | GET | [`/api/admin/level/params-patterns/:titleId`](#get-api-admin-level-params-patterns-titleid) | 管理者セッション + 権限 | パラメータパターン一覧 |
| 管理(レベル) | POST | [`/api/admin/level/params-patterns/:titleId`](#post-api-admin-level-params-patterns-titleid) | 管理者セッション + 権限 | パラメータパターン保存 |
| 管理(レベル) | DELETE | [`/api/admin/level/params-patterns/:id`](#delete-api-admin-level-params-patterns-id) | 管理者セッション + 権限 | パラメータパターン削除 |
| 管理(レベル) | GET | [`/api/admin/level/level-tables/:titleId`](#get-api-admin-level-level-tables-titleid) | 管理者セッション + 権限 | レベルテーブル一覧 |
| 管理(レベル) | POST | [`/api/admin/level/level-tables/:titleId`](#post-api-admin-level-level-tables-titleid) | 管理者セッション + 権限 | レベルテーブル保存 |
| 管理(レベル) | DELETE | [`/api/admin/level/level-tables/:tableId`](#delete-api-admin-level-level-tables-tableid) | 管理者セッション + 権限 | レベルテーブル削除 |
| 管理(レベル) | GET | [`/api/admin/level/effect-data/:titleId`](#get-api-admin-level-effect-data-titleid) | 管理者セッション + 権限 | 効果データ一覧 |
| 管理(レベル) | POST | [`/api/admin/level/effect-data/:titleId`](#post-api-admin-level-effect-data-titleid) | 管理者セッション + 権限 | 効果データ保存 |
| 管理(レベル) | DELETE | [`/api/admin/level/effect-data/:id`](#delete-api-admin-level-effect-data-id) | 管理者セッション + 権限 | 効果データ削除 |
| 管理(スキル) | GET | [`/api/admin/skills/effects/:titleId`](#get-api-admin-skills-effects-titleid) | 管理者セッション + 権限 | 効果マスタ一覧 |
| 管理(スキル) | POST | [`/api/admin/skills/effects/:titleId`](#post-api-admin-skills-effects-titleid) | 管理者セッション + 権限 | 効果マスタ作成 |
| 管理(スキル) | PUT | [`/api/admin/skills/effects/:titleId/:id`](#put-api-admin-skills-effects-titleid-id) | 管理者セッション + 権限 | 効果マスタ更新 |
| 管理(スキル) | DELETE | [`/api/admin/skills/effects/:titleId/:id`](#delete-api-admin-skills-effects-titleid-id) | 管理者セッション + 権限 | 効果マスタ削除 |
| 管理(スキル) | GET | [`/api/admin/skills/skills/:titleId`](#get-api-admin-skills-skills-titleid) | 管理者セッション + 権限 | スキル一覧 |
| 管理(スキル) | POST | [`/api/admin/skills/skills/:titleId`](#post-api-admin-skills-skills-titleid) | 管理者セッション + 権限 | スキル作成 |
| 管理(スキル) | PUT | [`/api/admin/skills/skills/:titleId/:id`](#put-api-admin-skills-skills-titleid-id) | 管理者セッション + 権限 | スキル更新 |
| 管理(スキル) | DELETE | [`/api/admin/skills/skills/:titleId/:id`](#delete-api-admin-skills-skills-titleid-id) | 管理者セッション + 権限 | スキル削除 |
| 管理(スキル) | GET | [`/api/admin/skills/trees/:titleId`](#get-api-admin-skills-trees-titleid) | 管理者セッション + 権限 | スキルツリー(DAG)一覧 |
| 管理(スキル) | POST | [`/api/admin/skills/trees/:titleId`](#post-api-admin-skills-trees-titleid) | 管理者セッション + 権限 | スキルツリー保存 |
| 管理(スキル) | DELETE | [`/api/admin/skills/trees/:titleId/:id`](#delete-api-admin-skills-trees-titleid-id) | 管理者セッション + 権限 | スキルツリー削除 |
| 管理(通貨) | GET | [`/api/admin/currency/:titleId`](#get-api-admin-currency-titleid) | 管理者セッション + 権限 | 通貨定義一覧 |
| 管理(通貨) | POST | [`/api/admin/currency/:titleId`](#post-api-admin-currency-titleid) | 管理者セッション + 権限 | 通貨定義作成 |
| 管理(通貨) | PUT | [`/api/admin/currency/:id`](#put-api-admin-currency-id) | 管理者セッション + 権限 | 通貨定義更新 |
| 管理(通貨) | DELETE | [`/api/admin/currency/:id`](#delete-api-admin-currency-id) | 管理者セッション + 権限 | 通貨定義削除 |
| 管理(ガチャ) | GET | [`/api/admin/gacha/:titleId`](#get-api-admin-gacha-titleid) | 管理者セッション + 権限 | ガチャ定義一覧 |
| 管理(ガチャ) | POST | [`/api/admin/gacha/:titleId`](#post-api-admin-gacha-titleid) | 管理者セッション + 権限 | ガチャ定義作成 |
| 管理(ガチャ) | PUT | [`/api/admin/gacha/:id`](#put-api-admin-gacha-id) | 管理者セッション + 権限 | ガチャ定義更新 |
| 管理(ガチャ) | DELETE | [`/api/admin/gacha/:id`](#delete-api-admin-gacha-id) | 管理者セッション + 権限 | ガチャ定義削除 |
| 管理(リーダーボード) | GET | [`/api/admin/leaderboards/boards/:titleId`](#get-api-admin-leaderboards-boards-titleid) | 管理者セッション + 権限 | ボード定義一覧 |
| 管理(リーダーボード) | POST | [`/api/admin/leaderboards/boards/:titleId`](#post-api-admin-leaderboards-boards-titleid) | 管理者セッション + 権限 | ボード定義作成 |
| 管理(リーダーボード) | DELETE | [`/api/admin/leaderboards/boards/:titleId/:leaderboardName`](#delete-api-admin-leaderboards-boards-titleid-leaderboardname) | 管理者セッション + 権限 | ボード定義削除（エントリも削除） |
| 管理(リーダーボード) | GET | [`/api/admin/leaderboards/entries/:titleId`](#get-api-admin-leaderboards-entries-titleid) | 管理者セッション + 権限 | エントリ一覧 |
| 管理(リーダーボード) | POST | [`/api/admin/leaderboards/entries/:titleId`](#post-api-admin-leaderboards-entries-titleid) | 管理者セッション + 権限 | エントリ登録/更新 |
| 管理(リーダーボード) | DELETE | [`/api/admin/leaderboards/entries/:entryId`](#delete-api-admin-leaderboards-entries-entryid) | 管理者セッション + 権限 | エントリ削除 |
| 管理(サポート) | GET | [`/api/admin/support/:titleId/tickets`](#get-api-admin-support-titleid-tickets) | 管理者セッション + 権限 | 問い合わせ一覧 |
| 管理(サポート) | PUT | [`/api/admin/support/tickets/:ticketId`](#put-api-admin-support-tickets-ticketid) | 管理者セッション + 権限 | 問い合わせ更新 |
| 管理(サポート) | POST | [`/api/admin/support/tickets/:ticketId/messages`](#post-api-admin-support-tickets-ticketid-messages) | 管理者セッション + 権限 | 問い合わせ返信 |
| 管理(サポート) | GET | [`/api/admin/support/:titleId/reports`](#get-api-admin-support-titleid-reports) | 管理者セッション + 権限 | 通報一覧 |
| 管理(サポート) | PUT | [`/api/admin/support/reports/:reportId`](#put-api-admin-support-reports-reportid) | 管理者セッション + 権限 | 通報更新 |
| 管理(サポート) | GET | [`/api/admin/support/:titleId/feedback`](#get-api-admin-support-titleid-feedback) | 管理者セッション + 権限 | フィードバック一覧 |
| 管理(サポート) | PUT | [`/api/admin/support/feedback/:feedbackId`](#put-api-admin-support-feedback-feedbackid) | 管理者セッション + 権限 | フィードバック更新 |

---

## 1. システム / 認証基盤

<a id="get-api-health"></a>
### GET /api/health
| 項目 | 内容 |
|---|---|
| 概要 | API 稼働確認用のヘルスチェック。 |
| 認証 | なし |
| リクエストヘッダー | 特になし |
| リクエストボディ | なし |
| レスポンスデータ (200) | （下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | 固定レスポンスを返すのみ。DB 接続確認は行わない。 |

**レスポンスデータ (200)**

  ```json
  { "message": "API is running", "status": 200 }
  ```
<a id="get-post-api-auth"></a>
### GET|POST /api/auth/*
| 項目 | 内容 |
|---|---|
| 概要 | Better Auth の認証ハンドラーへ委譲する。 |
| 認証 | Better Auth の仕様に従う（エンドポイントごとに異なる） |
| リクエストヘッダー / ボディ | Better Auth の仕様に従う |
| レスポンスデータ / ヘッダー | Better Auth のレスポンスに従う |
| 詳細 | `createAuth(c.env).handler(c.req.raw)` にそのまま転送する。具体的なサインアップ/サインイン/セッション等のパスは Better Auth の設定・プラグインにより決まる。本書では個別列挙しない。 |

---

## 2. クライアント向け API（v1 / プレイヤー）

ベースパス: `/api/v1/client`  
レスポンスは原則 v1 共通 envelope（`success` / `data` / `error`）。

### 2.1 アカウント（CustomID 認証）

<a id="post-api-v1-client-signup"></a>
#### POST /api/v1/client/signup
| 項目 | 内容 |
|---|---|
| 概要 | CustomID 方式の新規アカウント作成。Better Auth ユーザー・プレイヤー・ゲーム JWT をまとめて発行する。 |
| 認証 | タイトル API キー（`x-api-key`）。ただし対象タイトルに API キーが1件も設定されていない場合は不要。 |
| リクエストヘッダー | （下記参照） |
| リクエストボディ | - `displayName` 未指定時は `"Player"`。<br>- 文字数は UTF-16 ではなく Unicode コードポイント数で判定する。<br>（下記参照） |
| レスポンスデータ (200) | - `expiresAt`: epoch ms。JWT の `exp` と同じ期限。<br>（下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`（バリデーション失敗）, `401 UNAUTHORIZED`（APIキー不備/不一致）, `404 NOT_FOUND`（タイトル不存在）, `500 INTERNAL_ERROR`（作成失敗） |
| 詳細 | - サーバー側で `customId`（UUIDv4）を発行し、`<customId>@customid.internal` / パスワード=`customId` として Better Auth に登録する。<br>- `customId` は ID 兼パスワード相当の秘匿情報。クライアント側で安全に保管する必要がある。 |

**リクエストヘッダー**

  | ヘッダー | 必須 | 説明 |
  |---|---|---|
  | `Content-Type` | 推奨 | `application/json` |
  | `x-api-key` | 条件付き | タイトルに API キーが設定されている場合は必須 |

**リクエストボディ**

  ```json
  {
    "titleId": "string (必須)",
    "displayName": "string (任意, 1〜16 Unicodeコードポイント)"
  }
  ```

**レスポンスデータ (200)**

  ```json
  {
    "success": true,
    "data": {
      "customId": "uuid",
      "token": "jwt",
      "expiresAt": 0,
      "player": {
        "id": "pl_...",
        "titleId": "string",
        "displayName": "string",
        "userId": "string"
      }
    }
  }
  ```
<a id="post-api-v1-client-signin"></a>
#### POST /api/v1/client/signin
| 項目 | 内容 |
|---|---|
| 概要 | 既存 CustomID アカウントでログインし、ゲーム JWT を発行する。 |
| 認証 | タイトル API キー（条件付き、signup と同じ） |
| リクエストヘッダー | （下記参照） |
| リクエストボディ | （下記参照） |
| レスポンスデータ (200) | （下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`（APIキー不備/不一致、または認証失敗。認証失敗時は情報漏えい防止のため同一メッセージ）, `404 NOT_FOUND`（タイトル不存在）, `500 INTERNAL_ERROR` |
| 詳細 | - 認証失敗の詳細（IDの存在有無など）は返さない。<br>- 対象タイトルにプレイヤーが未作成の場合は自動作成する（同一アカウントで別タイトルに初回サインインするケースを許容）。<br>- 既存プレイヤーがいる場合は `lastLoginAt` / `updatedAt` を更新する。 |

**リクエストヘッダー**

  | ヘッダー | 必須 | 説明 |
  |---|---|---|
  | `Content-Type` | 推奨 | `application/json` |
  | `x-api-key` | 条件付き | タイトルに API キーが設定されている場合は必須 |

**リクエストボディ**

  ```json
  {
    "titleId": "string (必須)",
    "customId": "uuid (必須)"
  }
  ```

**レスポンスデータ (200)**

  ```json
  {
    "success": true,
    "data": {
      "customId": "uuid",
      "token": "jwt",
      "expiresAt": 0,
      "player": {
        "id": "pl_...",
        "titleId": "string",
        "displayName": "string",
        "userId": "string"
      }
    }
  }
  ```
### 2.2 プレイヤー

このグループは `playerApi` に定義され、`Authorization: Bearer <gameJWT>` 検証とタイトル API キー検証（条件付き）がルーター全体に適用される。

<a id="post-api-v1-client-get-player-info"></a>
#### POST /api/v1/client/get_player_info
| 項目 | 内容 |
|---|---|
| 概要 | 認証中プレイヤーの情報を取得する。 |
| 認証 | Bearer ゲーム JWT（必須） + `x-api-key`（タイトルにキー設定がある場合必須） |
| リクエストヘッダー | （下記参照） |
| リクエストボディ | - `params`: 任意。省略または空配列の場合は全パラメータを返す。<br>- 指定可能値: `profile`, `virtualCurrencies`, `inventories`, `skills`。<br>（下記参照） |
| レスポンスデータ (200) | - 要求したグループのみ含まれる。`inventories[].customData` は JSON 文字列をパースした値（パース不能時は `null`）。<br>（下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`（トークン不備/不正/期限切れ、または API キー不備/不一致）, `403 FORBIDDEN`（BAN 中）, `404 NOT_FOUND`（プレイヤー/タイトル不存在） |
| 詳細 | - 対象プレイヤーは JWT の `playerId`/`titleId` から特定する。リクエストボディで対象プレイヤーを指定させない。<br>- アクティブ BAN（`revokedAt` が null かつ期間内）がある場合は `403`。 |

**リクエストヘッダー**

  | ヘッダー | 必須 | 説明 |
  |---|---|---|
  | `Authorization` | 必須 | `Bearer <gameJWT>` |
  | `x-api-key` | 条件付き | タイトルに API キーが設定されている場合は必須 |
  | `Content-Type` | 推奨 | `application/json` |

**リクエストボディ**

  ```json
  {
    "params": ["profile", "virtualCurrencies", "inventories", "skills"]
  }
  ```

**レスポンスデータ (200)**

  ```json
  {
    "success": true,
    "data": {
      "profile": {
        "id": "string",
        "userId": "string",
        "titleId": "string",
        "displayName": "string",
        "lastLoginAt": 0,
        "createdAt": 0,
        "updatedAt": 0
      },
      "virtualCurrencies": [
        { "id": "...", "playerId": "...", "currencyCode": "GEM", "paidBalance": 0, "freeBalance": 0, "version": 0, "updatedAt": 0 }
      ],
      "inventories": [
        { "id": "...", "playerId": "...", "itemInstanceId": "...", "itemId": "...", "quantity": 1, "level": null, "exp": null, "customData": null, "acquiredAt": 0 }
      ],
      "skills": [
        { "id": "...", "playerId": "...", "skillId": "...", "level": 1, "isEquipped": false, "slotIndex": null, "acquiredAt": 0 }
      ]
    }
  }
  ```
<a id="post-api-v1-client-create-player"></a>
#### POST /api/v1/client/create_player
| 項目 | 内容 |
|---|---|
| 概要 | 同一タイトル・同一アカウント内にプレイヤーを追加作成する（複数プレイヤー許可方針）。 |
| 認証 | Bearer ゲーム JWT（必須） + `x-api-key`（条件付き） |
| リクエストヘッダー | （下記参照） |
| リクエストボディ | （下記参照） |
| レスポンスデータ (201) | - 新しく作成したプレイヤー向けのゲーム JWT も返す。<br>（下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`, `404 NOT_FOUND`（タイトル不存在）, `409 CONFLICT`（タイトルの `maxPlayers` 上限到達） |
| 詳細 | - 作成先タイトルはトークンの `titleId` を使用する（なりすまし防止）。<br>- プレイヤー数は同一タイトル・同一アカウントの既存件数で判定する。 |

**リクエストヘッダー**

  | ヘッダー | 必須 | 説明 |
  |---|---|---|
  | `Authorization` | 必須 | `Bearer <gameJWT>` |
  | `x-api-key` | 条件付き | タイトルに API キーが設定されている場合は必須 |
  | `Content-Type` | 推奨 | `application/json` |

**リクエストボディ**

  ```json
  { "displayName": "string (任意, 1〜16 Unicodeコードポイント)" }
  ```

**レスポンスデータ (201)**

  ```json
  {
    "success": true,
    "data": {
      "token": "jwt",
      "expiresAt": 0,
      "player": {
        "id": "pl_...",
        "titleId": "string",
        "displayName": "string",
        "userId": "string",
        "createdAt": 0
      }
    }
  }
  ```
<a id="post-api-v1-client-delete-player"></a>
#### POST /api/v1/client/delete_player
| 項目 | 内容 |
|---|---|
| 概要 | 認証中プレイヤーをソフトデリートする（BAN 履歴を作成して無効化）。 |
| 認証 | Bearer ゲーム JWT（必須） + `x-api-key`（条件付き） |
| リクエストヘッダー | （下記参照） |
| リクエストボディ | - 空ボディでも可（`{}` として扱う）。<br>（下記参照） |
| レスポンスデータ (200) | - 既にアクティブ BAN（ソフトデリート済み相当）がある場合は `alreadyDeleted: true` で成功扱い（冪等）。<br>（下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`, `404 NOT_FOUND` |
| 詳細 | - 物理削除は行わない。`player_bans` に無期限 BAN（`expiresAt: null`）を追加する。<br>- `bannedByUserId` には操作本人の userId（JWT の `sub`）を記録する。 |

**リクエストヘッダー**

  | ヘッダー | 必須 | 説明 |
  |---|---|---|
  | `Authorization` | 必須 | `Bearer <gameJWT>` |
  | `x-api-key` | 条件付き | タイトルに API キーが設定されている場合は必須 |
  | `Content-Type` | 推奨 | `application/json` |

**リクエストボディ**

  ```json
  { "reason": "string (任意, 1〜500文字)" }
  ```

**レスポンスデータ (200)**

  ```json
  {
    "success": true,
    "data": { "playerId": "pl_...", "deleted": true, "alreadyDeleted": false }
  }
  ```
### 2.3 フレンド

認証は 2.2 と同じ（`playerApi` のグローバル middleware）。

<a id="post-api-v1-client-friend-application"></a>
#### POST /api/v1/client/friend_application
| 項目 | 内容 |
|---|---|
| 概要 | 他プレイヤーへフレンド申請を送る。 |
| 認証 | Bearer ゲーム JWT（必須） + `x-api-key`（条件付き） |
| リクエストヘッダー | `Authorization`(必須), `x-api-key`(条件付き), `Content-Type`(推奨) |
| リクエストボディ | （下記参照） |
| レスポンスデータ (200) | - 既に自分が申請済み（Pending）の場合も `200` で `message: "Friend request already pending."` を含む。<br>（下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`（自分自身/同一アカウント宛）, `401 UNAUTHORIZED`, `403 FORBIDDEN`（BAN中 / Blocked関係）, `404 NOT_FOUND`（対象プレイヤー不存在または別タイトル）, `409 CONFLICT`（既にフレンド / 相手から申請済み / 既存関係の競合） |
| 詳細 | - 対象は同一タイトル内のプレイヤーに限る。同一 Better Auth アカウントに紐づくプレイヤー同士への申請は禁止。<br>- BAN 中のプレイヤーは操作不可。<br>- 相手から申請済みの場合は承認 API（`friend_approval`）の利用を促す `409` を返す。 |

**リクエストボディ**

  ```json
  { "targetPlayerId": "string (必須)" }
  ```

**レスポンスデータ (200)**

  ```json
  { "success": true, "data": { "relationId": "fr_...", "status": "Pending" } }
  ```
<a id="post-api-v1-client-friend-approval"></a>
#### POST /api/v1/client/friend_approval
| 項目 | 内容 |
|---|---|
| 概要 | 受信済みのフレンド申請を承認する。 |
| 認証 | Bearer ゲーム JWT（必須） + `x-api-key`（条件付き） |
| リクエストヘッダー | `Authorization`(必須), `x-api-key`(条件付き), `Content-Type`(推奨) |
| リクエストボディ | （下記参照） |
| レスポンスデータ (200) | - 既に承認済みの場合も `200` で `message: "Already accepted."` を含む。<br>（下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`, `403 FORBIDDEN`（BAN中）, `404 NOT_FOUND`（申請不存在）, `409 CONFLICT`（Pending 以外で承認不可） |
| 詳細 | 承認できるのは「相手(requester) → 自分(addressee)」の Pending 申請のみ。 |

**リクエストボディ**

  ```json
  { "requesterPlayerId": "string (必須)" }
  ```

**レスポンスデータ (200)**

  ```json
  { "success": true, "data": { "relationId": "fr_...", "status": "Accepted" } }
  ```
### 2.4 ユーザーデータ / タイトルデータ（クライアント向け）

このグループは各ハンドラーで `playerAuth` を検証する。`playerApi` のようなルーター全体の `x-api-key` 強制は掛かっていない（現状実装）。

<a id="get-api-v1-client-userdata"></a>
#### GET /api/v1/client/userdata
| 項目 | 内容 |
|---|---|
| 概要 | 自分の UserData を1件取得する。 |
| 認証 | Bearer ゲーム JWT（必須） |
| リクエストヘッダー | （下記参照） |
| クエリパラメータ | （下記参照） |
| リクエストボディ | なし |
| レスポンスデータ (200) | （下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`, `403 FORBIDDEN`（BAN中）, `404 NOT_FOUND`（プレイヤー不存在 / データ不存在 / `readPermission` が `Internal`） |
| 詳細 | `Internal` データはクライアントに存在を知らせないため `404` を返す。 |

**リクエストヘッダー**

  | ヘッダー | 必須 | 説明 |
  |---|---|---|
  | `Authorization` | 必須 | `Bearer <gameJWT>` |

**クエリパラメータ**

  | 名前 | 必須 | 説明 |
  |---|---|---|
  | `key` | 必須 | 1〜128文字。`[a-zA-Z0-9_\-./]+` |

**レスポンスデータ (200)**

  ```json
  { "success": true, "data": { "key": "string", "value": "string", "readPermission": "Public|Private|Internal", "writePermission": "Client|Server", "version": 1, "updatedAt": 0 } }
  ```
<a id="post-api-v1-client-userdata"></a>
#### POST /api/v1/client/userdata
| 項目 | 内容 |
|---|---|
| 概要 | 自分の UserData を作成/更新する（クライアント書き込み）。 |
| 認証 | Bearer ゲーム JWT（必須） |
| リクエストヘッダー | `Authorization`(必須), `Content-Type`(推奨) |
| リクエストボディ | （下記参照） |
| レスポンスデータ | - 新規作成: `201` / 更新: `200`<br>（下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`, `403 FORBIDDEN`（BAN中 / `writePermission` が `Client` でない既存キー）, `404 NOT_FOUND`（プレイヤー不存在） |
| 詳細 | 新規作成時の既定権限は `readPermission: "Private"`, `writePermission: "Client"`。既存キー更新時は `version` を +1 する。 |

**リクエストボディ**

  ```json
  { "key": "string (必須, 1〜128, [a-zA-Z0-9_\\-./]+)", "value": "string (必須, 512 Unicodeコードポイント以内)" }
  ```

**レスポンスデータ**

  ```json
  { "success": true, "data": { "key": "...", "value": "...", "version": 1, "updatedAt": 0 } }
  ```
<a id="get-api-v1-client-readonly"></a>
#### GET /api/v1/client/readonly
| 項目 | 内容 |
|---|---|
| 概要 | 自分の UserData を1件取得する（`/userdata` GET と同等の読み取り用）。 |
| 認証 | Bearer ゲーム JWT（必須） |
| リクエストヘッダー | `Authorization`(必須) |
| クエリパラメータ | `key`（必須, `/userdata` GET と同じ） |
| リクエストボディ | なし |
| レスポンスデータ (200) | `/userdata` GET と同じ |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー / 詳細 | `/userdata` GET と同じ |
<a id="get-api-v1-client-titledata"></a>
#### GET /api/v1/client/titledata
| 項目 | 内容 |
|---|---|
| 概要 | タイトル共通データ（TitleData）を1件取得する。 |
| 認証 | Bearer ゲーム JWT（必須） |
| リクエストヘッダー | `Authorization`(必須) |
| クエリパラメータ | （下記参照） |
| リクエストボディ | なし |
| レスポンスデータ (200) | （下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`, `404 NOT_FOUND`（プレイヤー不存在 / データ不存在 / `Internal`） |
| 詳細 | 対象タイトルはトークンの `titleId`。`Internal` は `404` で隠蔽する。 |

**クエリパラメータ**

  | 名前 | 必須 | 説明 |
  |---|---|---|
  | `key` | 必須 | 1〜128文字。`[a-zA-Z0-9_\-./]+` |

**レスポンスデータ (200)**

  ```json
  { "success": true, "data": { "key": "string", "value": "string", "readPermission": "Public|Internal", "updatedAt": 0 } }
  ```
<a id="get-api-v1-client-title-readonly"></a>
#### GET /api/v1/client/title_readonly
| 項目 | 内容 |
|---|---|
| 概要 | TitleData を1件取得する（`/titledata` と同等）。 |
| 認証 / ヘッダー / クエリ / ボディ / レスポンス / エラー | `GET /api/v1/client/titledata` と同じ |
### 2.5 サポート（問い合わせ・通報・フィードバック）

`supportApi` 全体に Bearer 認証 + タイトル API キー検証（条件付き）が適用される。いずれも **UTC 日付（YYYY-MM-DD）あたり 1 プレイヤー 1 件**の制約があり、同日重複は `409`。

<a id="post-api-v1-client-support-tickets"></a>
#### POST /api/v1/client/support/tickets
| 項目 | 内容 |
|---|---|
| 概要 | サポート問い合わせ（チケット）を作成する。 |
| 認証 | Bearer ゲーム JWT（必須） + `x-api-key`（条件付き） |
| リクエストヘッダー | `Authorization`(必須), `x-api-key`(条件付き), `Content-Type`(推奨) |
| リクエストボディ | （下記参照） |
| レスポンスデータ (201) | `{ "success": true, "data": { "ticketId": "tck_...", "dayKey": "YYYY-MM-DD" } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`, `404 NOT_FOUND`（プレイヤー不存在）, `409 CONFLICT`（同日 UTC 内で既に送信済み） |
| 詳細 | チケット本体と最初のメッセージ（authorType=`player`）を作成する。 |

**リクエストボディ**

  ```json
  { "category": "account|billing|gameplay|bug|other", "subject": "string (1〜120文字)", "body": "string (1〜5000文字)", "priority": "low|medium|high|urgent (任意, 既定: medium)" }
  ```
<a id="post-api-v1-client-support-reports"></a>
#### POST /api/v1/client/support/reports
| 項目 | 内容 |
|---|---|
| 概要 | 他プレイヤーを通報する。 |
| 認証 | Bearer ゲーム JWT（必須） + `x-api-key`（条件付き） |
| リクエストヘッダー | `Authorization`(必須), `x-api-key`(条件付き), `Content-Type`(推奨) |
| リクエストボディ | （下記参照） |
| レスポンスデータ (201) | `{ "success": true, "data": { "reportId": "rpt_...", "dayKey": "YYYY-MM-DD" } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`（自分自身の通報含む）, `401 UNAUTHORIZED`, `404 NOT_FOUND`（対象は同一タイトルのみ）, `409 CONFLICT`（同日 UTC 内で既に送信済み） |

**リクエストボディ**

  ```json
  { "targetPlayerId": "string (必須)", "reason": "cheating|harassment|inappropriate_name|spam|other", "summary": "string (1〜2000文字)", "evidence": "string (任意, 〜1000文字)", "severity": "low|medium|high|critical (任意, 既定: medium)" }
  ```
<a id="post-api-v1-client-support-feedback"></a>
#### POST /api/v1/client/support/feedback
| 項目 | 内容 |
|---|---|
| 概要 | フィードバック（バグ報告/要望/意見）を送信する。 |
| 認証 | Bearer ゲーム JWT（必須） + `x-api-key`（条件付き） |
| リクエストヘッダー | `Authorization`(必須), `x-api-key`(条件付き), `Content-Type`(推奨) |
| リクエストボディ | - `rating`: 任意、1〜5 の整数。<br>（下記参照） |
| レスポンスデータ (201) | `{ "success": true, "data": { "feedbackId": "fb_...", "dayKey": "YYYY-MM-DD" } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `409 CONFLICT`（同日 UTC 内で既に送信済み） |

**リクエストボディ**

  ```json
  { "type": "bug|suggestion|opinion|other", "title": "string (1〜120文字)", "body": "string (1〜5000文字)", "rating": 1 }
  ```
### 2.6 タイトル公開

<a id="get-api-v1-client-titles-titleid-game-date"></a>
#### GET /api/v1/client/titles/:titleId/game-date
| 項目 | 内容 |
|---|---|
| 概要 | タイトルの「日替わり時刻（UTC）」を考慮した、現在のゲーム内日付を返す。 |
| 認証 | タイトル API キー（条件付き）。プレイヤー JWT は不要。 |
| リクエストヘッダー | （下記参照） |
| パスパラメータ | `titleId`（対象タイトル ID） |
| リクエストボディ | なし |
| レスポンスデータ (200) | - `dateResetHourUtc`: -23〜23 の整数（タイトル設定）。<br>- `gameDate`: `dateResetHourUtc` 時に日付が切り替わるよう補正した UTC 日付。<br>- `calculatedAt`: 計算時刻（epoch ms）。<br>（下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `401 UNAUTHORIZED`（APIキー不備/不一致）, `404 NOT_FOUND`（タイトル不存在） |
| 詳細 | ログインボーナスや期間限定イベントの日付判定に使う想定。 |

**リクエストヘッダー**

  | ヘッダー | 必須 | 説明 |
  |---|---|---|
  | `x-api-key` | 条件付き | タイトルに API キーが設定されている場合は必須 |

**レスポンスデータ (200)**

  ```json
  { "success": true, "data": { "titleId": "string", "dateResetHourUtc": 0, "gameDate": "YYYY-MM-DD", "calculatedAt": 0 } }
  ```
### 2.7 ガチャ

<a id="post-api-v1-client-draw-lottery"></a>
#### POST /api/v1/client/draw_lottery
| 項目 | 内容 |
|---|---|
| 概要 | ガチャ抽選を実行する（サーバー権威）。通貨消費・景品付与・ログ記録をサーバー側で行い、結果のみ返す。 |
| 認証 | Bearer ゲーム JWT（`playerAuth` 必須） |
| リクエストヘッダー | `Authorization: Bearer <gameJWT>`（必須）<br>`Content-Type: application/json`（推奨） |
| リクエストボディ | 下記JSON |
| レスポンスデータ (200) | 下記JSON |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`（バリデーション不正 / inactive / unsupported / invalid / free_only 等）<br>`401 UNAUTHORIZED`（トークン不備/不正/期限切れ）<br>`404 NOT_FOUND`（ガチャ等が存在しない）<br>`409 CONFLICT`（残高不足など）<br>`500 INTERNAL_ERROR` |

**リクエストボディ**

```json
{
  "gachaKey": "string (必須, 1〜128文字)",
  "pullCount": 1,
  "idempotencyKey": "string (必須, 8〜128文字)"
}
```

- `pullCount`: 1以上の整数（最大100）。
- `idempotencyKey`: 冪等キー。同じキーで再送した場合は再実行せず同一結果を返す（リトライ安全）。

**レスポンスデータ (200)**

```json
{
  "success": true,
  "data": {
    "idempotentReplay": false,
    "drawId": "string",
    "gachaKey": "string",
    "pullCount": 1,
    "currencyCode": "string",
    "costAmount": 0,
    "prizes": [],
    "balance": {}
  }
}
```

**詳細**
- 対象プレイヤー/タイトルは JWT（`playerAuth`）から特定する。クライアントから `playerId/titleId` を信用しない。
- 抽選・通貨消費・インベントリ付与・ログはサービス層で原子的に処理する。
- `idempotencyKey` により冪等（同一キーの再送は `idempotentReplay: true` で既存結果を返す）。


---

## 3. サーバー向け API（v1 / サーバー権限）

ベースパス: `/api/v1/server`  
ゲームサーバー等の信頼されたバックエンドから呼ぶ想定。プレイヤー JWT は使わず、タイトル API キーで認証する。

### 3.1 認証・共通

- **認証**: `x-api-key`（対象タイトルに API キーが設定されている場合のみ必須）
- **キー検証の特徴**:
  - `api_keys` JSON 配列の各要素 `{ secretKey, expiresAt }` を参照。
  - `expiresAt` は数値（epoch ms）で判定。未設定（null/undefined）は無期限。数値以外は期限切れ扱い。
  - 提供されたキーと候補キーはそれぞれ SHA-256 でハッシュ化し、`crypto.subtle.timingSafeEqual` で比較する（タイミング攻撃耐性）。
  - `api_keys` JSON が壊れている/配列でない場合は `500 INTERNAL_ERROR`（フェイルクローズ）。キー未設定（空配列）の場合のみ認証スキップ。
- **UserData 系の対象特定**: `playerId` から所属タイトルを引き、当該タイトルの API キーで認証する。
- **TitleData 系の対象特定**: リクエストで指定された `titleId` の API キーで認証する。

<a id="get-api-v1-server-userdata"></a>
#### GET /api/v1/server/userdata
| 項目 | 内容 |
|---|---|
| 概要 | 指定プレイヤーの UserData を1件取得する（サーバー権限。`Internal` も取得可能）。 |
| 認証 | `x-api-key`（条件付き） |
| リクエストヘッダー | `x-api-key`(条件付き) |
| クエリパラメータ | `playerId`(必須), `key`(必須, 1〜128文字, `[a-zA-Z0-9_\-./]+`) |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "data": { "key": "...", "value": "...", "readPermission": "Public|Private|Internal", "writePermission": "Client|Server", "version": 1, "updatedAt": 0 } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400 INVALID_REQUEST`, `401 UNAUTHORIZED`, `404 NOT_FOUND`（プレイヤー不存在 / データ不存在）, `500 INTERNAL_ERROR`（APIキー設定不正） |
| 詳細 | クライアント向け GET と異なり `Internal` も返す。 |
<a id="post-api-v1-server-userdata"></a>
#### POST /api/v1/server/userdata
| 項目 | 内容 |
|---|---|
| 概要 | UserData を upsert する（サーバー権限の既定権限で作成/更新）。 |
| 認証 | `x-api-key`（条件付き） |
| リクエストヘッダー | `x-api-key`(条件付き), `Content-Type`(推奨) |
| リクエストボディ | `{ "playerId": "string(必須)", "key": "string(必須)", "value": "string(必須, 512 Unicodeコードポイント以内)" }` |
| レスポンスデータ (201/200) | `{ "success": true, "data": { "key": "...", "value": "...", "version": 1, "updatedAt": 0 } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `401`, `404`, `500` |
| 詳細 | 新規作成時の既定権限は `Private/Server`。既存更新時は `version` を +1 し、権限は既存値を維持する。 |
<a id="post-api-v1-server-readonly"></a>
#### POST /api/v1/server/readonly
| 項目 | 内容 |
|---|---|
| 概要 | UserData を upsert し、`Public/Server` 権限に設定する。 |
| 認証 | `x-api-key`（条件付き） |
| リクエストヘッダー | `x-api-key`(条件付き), `Content-Type`(推奨) |
| リクエストボディ | `POST /api/v1/server/userdata` と同じ |
| レスポンスデータ (201/200) | `POST /api/v1/server/userdata` と同じ |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | 同上 |
| 詳細 | 新規・更新とも `readPermission: "Public"`, `writePermission: "Server"` を設定する。 |
<a id="get-api-v1-server-internal"></a>
#### GET /api/v1/server/internal
| 項目 | 内容 |
|---|---|
| 概要 | UserData を1件取得する（Internal 含む）。`GET /api/v1/server/userdata` と同等。 |
| 認証 / ヘッダー / クエリ / ボディ / レスポンス / エラー | `GET /api/v1/server/userdata` と同じ |
<a id="post-api-v1-server-internal"></a>
#### POST /api/v1/server/internal
| 項目 | 内容 |
|---|---|
| 概要 | UserData を upsert し、`Internal/Server` 権限に設定する。 |
| 認証 | `x-api-key`（条件付き） |
| リクエストヘッダー | `x-api-key`(条件付き), `Content-Type`(推奨) |
| リクエストボディ | `POST /api/v1/server/userdata` と同じ |
| レスポンスデータ (201/200) | `POST /api/v1/server/userdata` と同じ |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | 同上 |
| 詳細 | 新規・更新とも `readPermission: "Internal"`, `writePermission: "Server"` を設定する。 |
<a id="get-api-v1-server-titledata"></a>
#### GET /api/v1/server/titledata
| 項目 | 内容 |
|---|---|
| 概要 | TitleData を1件取得する（サーバー権限。`Internal` も取得可能）。 |
| 認証 | `x-api-key`（条件付き） |
| リクエストヘッダー | `x-api-key`(条件付き) |
| クエリパラメータ | `titleId`(必須), `key`(必須, 1〜128文字, `[a-zA-Z0-9_\-./]+`) |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "data": { "key": "...", "value": "...", "readPermission": "Public|Internal", "updatedAt": 0 } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `401`, `404`, `500` |
<a id="post-api-v1-server-titledata"></a>
#### POST /api/v1/server/titledata
| 項目 | 内容 |
|---|---|
| 概要 | TitleData を upsert する。 |
| 認証 | `x-api-key`（条件付き） |
| リクエストヘッダー | `x-api-key`(条件付き), `Content-Type`(推奨) |
| リクエストボディ | `{ "titleId": "string(必須)", "key": "string(必須)", "value": "string(必須, 512 Unicodeコードポイント以内)" }` |
| レスポンスデータ (201/200) | `{ "success": true, "data": { "key": "...", "value": "...", "readPermission": "Public|Internal", "updatedAt": 0 } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `401`, `404`, `500` |
| 詳細 | 新規作成時の既定 `readPermission` は `Public`。既存更新時は権限を維持する。 |
<a id="post-api-v1-server-title-readonly"></a>
#### POST /api/v1/server/title_readonly
| 項目 | 内容 |
|---|---|
| 概要 | TitleData を upsert し、`readPermission: "Public"` を設定する。 |
| 認証 / ヘッダー / ボディ / レスポンス / エラー | `POST /api/v1/server/titledata` と同様 |
| 詳細 | 新規・更新とも `Public` を設定する。 |
<a id="get-api-v1-server-title-internal"></a>
#### GET /api/v1/server/title_internal
| 項目 | 内容 |
|---|---|
| 概要 | TitleData を1件取得する（Internal 含む）。`GET /api/v1/server/titledata` と同等。 |
| 認証 / ヘッダー / クエリ / ボディ / レスポンス / エラー | `GET /api/v1/server/titledata` と同じ |
<a id="post-api-v1-server-title-internal"></a>
#### POST /api/v1/server/title_internal
| 項目 | 内容 |
|---|---|
| 概要 | TitleData を upsert し、`readPermission: "Internal"` を設定する。 |
| 認証 / ヘッダー / ボディ / レスポンス / エラー | `POST /api/v1/server/titledata` と同様 |
| 詳細 | 新規・更新とも `Internal` を設定する。 |

---

## 4. 管理 API（/api/admin）

ベースパス: `/api/admin`  
同一オリジンの管理ダッシュボードからの利用を想定する。

### 4.1 共通

- **認証**: Better Auth のセッション Cookie（`adminOnly` ミドルウェア）
  - 未認証: `401` `{ "error": "Unauthorized" }`
  - `role` が `user` または未設定: `403` `{ "error": "Forbidden" }`
- **権限**: `requirePermission(resource, action)` で追加チェック。不足時は `403` `{ "error": "Forbidden" }`。
- **レスポンス形式**: v1 envelope ではなく、`{ success: true, ... }` または `{ error: "..." }` 等（エンドポイントにより異なる）。
- **レスポンスヘッダー**: `Content-Type: application/json`

### 4.2 基本 / ユーザー管理

<a id="get-api-admin-config"></a>
#### GET /api/admin/config
| 項目 | 内容 |
|---|---|
| 概要 | 管理画面向けの実行時設定を返す。 |
| 認証 | 管理者セッション + `dashboard:read` |
| リクエストヘッダー | セッション Cookie |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "config": { "assetsEnabled": false, "r2PublicBucket": "" } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | `ASSETS_ENABLED` / `R2_PUBLIC_BUCKET` 環境変数を返す。 |
<a id="get-api-admin-dashboard"></a>
#### GET /api/admin/dashboard
| 項目 | 内容 |
|---|---|
| 概要 | ダッシュボード用の疎通エンドポイント。 |
| 認証 | 管理者セッション + `dashboard:read` |
| リクエストヘッダー | セッション Cookie |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "message": "Dashboard" }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="post-api-admin-contents"></a>
#### POST /api/admin/contents
| 項目 | 内容 |
|---|---|
| 概要 | コンテンツ作成のプレースホルダ。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie |
| リクエストボディ | なし（未使用） |
| レスポンスデータ (200) | `{ "message": "Created" }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | 現状は固定レスポンスのみ。 |
<a id="put-api-admin-system"></a>
#### PUT /api/admin/system
| 項目 | 内容 |
|---|---|
| 概要 | システム更新のプレースホルダ。 |
| 認証 | 管理者セッション + `system:update` |
| リクエストヘッダー | セッション Cookie |
| リクエストボディ | なし（未使用） |
| レスポンスデータ (200) | `{ "message": "Updated" }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="get-api-admin-users"></a>
#### GET /api/admin/users
| 項目 | 内容 |
|---|---|
| 概要 | 管理対象ユーザー一覧を返す。 |
| 認証 | 管理者セッション + `users:read` |
| リクエストヘッダー | セッション Cookie |
| リクエストボディ | なし |
| レスポンスデータ (200) | （下記参照） |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | `authMethods` は `account.providerId` と passkey の有無から合成する。日時は epoch ms に正規化。 |

**レスポンスデータ (200)**

  ```json
  { "users": [ { "id": "string", "name": "string", "email": "string", "role": "root|senior_staff|staff|user", "banned": false, "banReason": null, "createdAt": 0, "updatedAt": 0, "authMethods": ["credential","google","passkey"] } ] }
  ```
<a id="put-api-admin-users-id-role"></a>
#### PUT /api/admin/users/:id/role
| 項目 | 内容 |
|---|---|
| 概要 | 対象ユーザーのロールを変更する。 |
| 認証 | 管理者セッション + `users:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `id`（対象ユーザー ID） |
| リクエストボディ | `{ "role": "root|senior_staff|staff|user" }` |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（role不正）, `403`（権限不足/自分自身/操作不可）, `404` |
| 詳細 | 自分自身は変更不可。`root` は root 以外を管理可能。`senior_staff` は `staff/user` のみ管理・付与可能。更新時に `requestedRole` を `null` にクリアする。 |
<a id="post-api-admin-users-id-soft-delete"></a>
#### POST /api/admin/users/:id/soft-delete
| 項目 | 内容 |
|---|---|
| 概要 | ユーザーを無効化する（BAN 扱い。実データは残す）。 |
| 認証 | 管理者セッション + `users:update` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `403`, `404` |
| 詳細 | `banned=true`, `banReason`（未設定なら `soft_deleted`）, `banExpires=null` を設定。 |
<a id="post-api-admin-users-id-restore"></a>
#### POST /api/admin/users/:id/restore
| 項目 | 内容 |
|---|---|
| 概要 | ソフトデリート済みユーザーを復元する。 |
| 認証 | 管理者セッション + `users:update` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `403`, `404` |
<a id="delete-api-admin-users-id"></a>
#### DELETE /api/admin/users/:id
| 項目 | 内容 |
|---|---|
| 概要 | ユーザーを物理削除する（ソフトデリート済みのみ対象）。 |
| 認証 | 管理者セッション + `users:update` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `403`, `404`, `409`（未ソフトデリート） |
### 4.3 タイトル管理

<a id="get-api-admin-titles"></a>
#### GET /api/admin/titles
| 項目 | 内容 |
|---|---|
| 概要 | タイトル一覧（設定 + 統計 + titleData）を返す。 |
| 認証 | 管理者セッション + `dashboard:read` |
| リクエストヘッダー | セッション Cookie |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "titles": [ { ...game_titles列, "apiKeys": "[] or JSON文字列", "titleData": [ { "id","key","value","readPermission" } ], "stats": { ... } | null } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | `apiKeys` は `root` / `senior_staff` のみ実値を返し、それ以外は `"[]"`。`stats` 未作成時は `null`。 |
<a id="post-api-admin-titles"></a>
#### POST /api/admin/titles
| 項目 | 内容 |
|---|---|
| 概要 | タイトルを作成する。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| リクエストボディ | `{ "name": "string (必須)" }` |
| レスポンスデータ (200) | `{ "success": true, "title": { ...titleDto } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `500` |
| 詳細 | `id` は `title-001` 形式で採番。stats 行も同時に作成する。 |
<a id="put-api-admin-titles-id"></a>
#### PUT /api/admin/titles/:id
| 項目 | 内容 |
|---|---|
| 概要 | タイトル設定を更新する（titleData の全置換を含む）。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `id`<br>- **リクエストボディ**（任意）:<br>（下記参照） |
| レスポンスデータ (200) | `{ "success": true, "title": { ...titleDto } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（バリデーション）, `403`（apiKeys 変更は `root` / `senior_staff` のみ）, `404` |
| 詳細 | `dateResetHourUtc` は -23〜23 の整数。`maxPlayers` は 1〜1000。`titleData` 指定時は既存を全削除して再挿入（全置換）。 |

**パスパラメータ**

  ```json
  { "name": "string", "environment": "development|staging|production|review", "apiKeys": [ { "id": "string", "name": "string", "role": "senior|staff|user", "expiry": "YYYY-MM-DD|null", "secretKey": "string(30文字以上)" } ], "dateResetHourUtc": 0, "maxPlayers": 5, "titleData": [ { "id"?: "string", "key": "string", "value": "string|object", "readPermission": "Public|ReadOnly|Internal" } ] }
  ```
<a id="delete-api-admin-titles-id"></a>
#### DELETE /api/admin/titles/:id
| 項目 | 内容 |
|---|---|
| 概要 | タイトルを削除する。 |
| 認証 | 管理者セッション + `contents:delete` かつ実行者が `root` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（最後の1件は削除不可）, `403` |
### 4.4 グループ（ギルド）管理

<a id="get-api-admin-groups-titleid"></a>
#### GET /api/admin/groups/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | タイトル内のギルド一覧（メンバー・掲示板含む）を返す。 |
| 認証 | 管理者セッション + `dashboard:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "guilds": [ { "id","name","tag","level","currentNumberOfMembers","maxMembers","leaderName","notice","joinPolicy","createdAt","members":[...],"posts":[ { "id","title","authorName","content","createdAt","replies":[...] } ] } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | N+1 取得の現状実装。ギルド0件かつ対象タイトルにプレイヤーが存在する場合、テスト用シードギルドを1件自動作成する（副作用あり）。 |
<a id="delete-api-admin-groups-groupid"></a>
#### DELETE /api/admin/groups/:groupId
| 項目 | 内容 |
|---|---|
| 概要 | ギルドを削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `groupId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="delete-api-admin-groups-posts-postid"></a>
#### DELETE /api/admin/groups/posts/:postId
| 項目 | 内容 |
|---|---|
| 概要 | ギルド掲示板のスレッドを削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `postId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="delete-api-admin-groups-replies-replyid"></a>
#### DELETE /api/admin/groups/replies/:replyId
| 項目 | 内容 |
|---|---|
| 概要 | ギルド掲示板の返信を削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `replyId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
### 4.5 プレイヤー管理（管理画面）

<a id="get-api-admin-players-titleid"></a>
#### GET /api/admin/players/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | タイトル内のプレイヤー一覧を返す。 |
| 認証 | 管理者セッション + `users:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "players": [ { "account_id","user_id","display_name","email","ip","last_login_at","created_at","status":"active|suspended|banned","level":1,"gold":0,"gems":0,"guild": { "id","name","role" } | null } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | BAN状態はアクティブBANの有無/期限で判定。gold/gems は `virtualCurrencies` の `GOLD`/`GEM` から集計（現状固定コード）。 |
<a id="get-api-admin-players-playerid-friends"></a>
#### GET /api/admin/players/:playerId/friends
| 項目 | 内容 |
|---|---|
| 概要 | 指定プレイヤーのフレンド関係一覧を返す（閲覧のみ）。 |
| 認証 | 管理者セッション + `users:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `playerId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "friends": [ { "id","other_player_id","other_display_name","status":"Pending|Accepted|Blocked","direction":"outgoing|incoming","created_at","updated_at" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `404` |
<a id="put-api-admin-players-playerid-status"></a>
#### PUT /api/admin/players/:playerId/status
| 項目 | 内容 |
|---|---|
| 概要 | プレイヤーの状態（active/suspended/banned）を変更する。 |
| 認証 | 管理者セッション + `users:update` かつ実行者が `root` または `senior_staff` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `playerId` |
| リクエストボディ | `{ "status": "active|suspended|banned", "reason"?: "string" }` |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `403`, `404` |
| 詳細 | 既存アクティブBANを revoke してから、`suspended/banned` の場合に新しい BAN レコードを作成。`suspended` は7日間、`banned` は無期限。 |
<a id="delete-api-admin-players-playerid"></a>
#### DELETE /api/admin/players/:playerId
| 項目 | 内容 |
|---|---|
| 概要 | プレイヤーを物理削除する（非常用）。 |
| 認証 | 管理者セッション + `users:delete` かつ実行者が `root` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `playerId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `403`, `404` |
| 詳細 | DB 外部キーの cascade に依存して関連データも削除される。 |
### 4.6 マスターデータ（アイテム定義）

<a id="get-api-admin-master-items-titleid"></a>
#### GET /api/admin/master/items/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | タイトル内のアイテム定義一覧と、選択肢用のレベルテーブル/スキルツリー一覧を返す。 |
| 認証 | 管理者セッション + `dashboard:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "items": [ { "id","itemId","name","description","iconUrl","itemType","category","tags":[],"rarity","maxStack","levelTableId","skillTreeId","version","updatedAt" } ], "levelTables": [ { "id","tableKey","maxLevel" } ], "skillTrees": [ { "id","graphKey","name" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | アイテム定義が0件の場合、デフォルトのサンプル2件を自動挿入する（副作用あり）。 |
<a id="post-api-admin-master-items-titleid"></a>
#### POST /api/admin/master/items/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | アイテム定義を作成する。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "itemId":"string(必須)","name":"string(必須)","itemType":"string(必須)","description"?:"string","iconUrl"?:"string|null","category"?:"string","tags"?:"string[]","rarity"?:1,"maxStack"?:number|null,"levelTableId"?:"string|null","skillTreeId"?:"string|null" }` |
| レスポンスデータ (200) | `{ "success": true, "id": "item_..." }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（必須不足 / itemId重複 / 参照先不正） |
<a id="put-api-admin-master-items-id"></a>
#### PUT /api/admin/master/items/:id
| 項目 | 内容 |
|---|---|
| 概要 | アイテム定義を更新する。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `id`（内部ID） |
| リクエストボディ | POST と同様のフィールド（任意）。未指定フィールドは既存値を維持。 |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `404` |
<a id="delete-api-admin-master-items-id"></a>
#### DELETE /api/admin/master/items/:id
| 項目 | 内容 |
|---|---|
| 概要 | アイテム定義を削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `404` |
### 4.7 バンドル管理

<a id="get-api-admin-bundles-titleid"></a>
#### GET /api/admin/bundles/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | タイトル内のバンドル一覧を返す。 |
| 認証 | 管理者セッション + `dashboard:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "bundles": [ { "id","titleId","bundleKey","name","description","tags":[],"items":[{"itemId","quantity","weight"}],"version","createdAt","updatedAt" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="post-api-admin-bundles-titleid"></a>
#### POST /api/admin/bundles/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | バンドルを作成する。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "bundleKey":"string(必須)","name":"string(必須)","description"?:"string","tags"?:"string[]","items":[{"itemId":"string","quantity":1,"weight":1}] }` |
| レスポンスデータ (200) | `{ "success": true, "id": "bundle_..." }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（バリデーション / bundleKey重複 / 参照アイテム不存在 / maxStack超過） |
| 詳細 | `items` は1件以上。`quantity`/`weight` は 1 以上の整数。`itemId` 重複不可。 |
<a id="put-api-admin-bundles-id"></a>
#### PUT /api/admin/bundles/:id
| 項目 | 内容 |
|---|---|
| 概要 | バンドルを更新する。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `id` |
| リクエストボディ | POST と同様（任意）。未指定は既存値を維持。 |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `404` |
<a id="delete-api-admin-bundles-id"></a>
#### DELETE /api/admin/bundles/:id
| 項目 | 内容 |
|---|---|
| 概要 | バンドルを削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `404` |
### 4.8 レベル / パラメータ / 効果（管理）

<a id="get-api-admin-level-params-patterns-titleid"></a>
#### GET /api/admin/level/params-patterns/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | パラメータパターン一覧を返す。 |
| 認証 | 管理者セッション + `contents:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "patterns": [ { "id","titleId","patternKey","name","description","paramDefs":[],"createdAt","updatedAt" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="post-api-admin-level-params-patterns-titleid"></a>
#### POST /api/admin/level/params-patterns/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | パラメータパターンを作成/更新する。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "id"?:"string","patternKey":"string(必須)","name":"string(必須)","description"?:"string","paramDefs"?:"array" }` |
| レスポンスデータ (200) | `{ "success": true, "id": "..." }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `500` |
<a id="delete-api-admin-level-params-patterns-id"></a>
#### DELETE /api/admin/level/params-patterns/:id
| 項目 | 内容 |
|---|---|
| 概要 | パラメータパターンを削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="get-api-admin-level-level-tables-titleid"></a>
#### GET /api/admin/level/level-tables/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | レベルテーブル一覧（各行を含む）を返す。 |
| 認証 | 管理者セッション + `contents:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "tables": [ { "id","titleId","tableKey","name","description","maxLevel","version","paramsPatternId","createdAt","updatedAt","tags":[],"rows":[ { "level","cumulativeExp","params":{},"effectIds":[] } ] } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="post-api-admin-level-level-tables-titleid"></a>
#### POST /api/admin/level/level-tables/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | レベルテーブルを作成/更新する（行は全置換）。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "id"?:"string","tableKey":"string(必須)","description"?:"string","maxLevel"?:1,"version"?:1,"paramsPatternId"?:"string|null","tags"?:"string[]","rows"?: [ { "level":1,"cumulativeExp":0,"params":{},"effectIds":[] } ] }` |
| レスポンスデータ (200) | `{ "success": true, "tableId": "..." }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `500` |
| 詳細 | 既存テーブル更新時は既存行を削除して再登録する。 |
<a id="delete-api-admin-level-level-tables-tableid"></a>
#### DELETE /api/admin/level/level-tables/:tableId
| 項目 | 内容 |
|---|---|
| 概要 | レベルテーブルを削除する（行も削除）。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `tableId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="get-api-admin-level-effect-data-titleid"></a>
#### GET /api/admin/level/effect-data/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | 効果データ一覧を返す（level 管理系）。 |
| 認証 | 管理者セッション + `contents:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "effects": [ { "id","titleId","effectKey","name","description","tags":[],"effectType","parameters":"{}" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="post-api-admin-level-effect-data-titleid"></a>
#### POST /api/admin/level/effect-data/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | 効果データを作成/更新する（level 管理系）。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "id"?:"string","effectKey":"string(必須)","name":"string(必須)","description"?:"string","tags"?:"string[]","effectType"?:"string","parameters"?:"string(JSON)" }` |
| レスポンスデータ (200) | `{ "success": true, "id": "..." }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `500` |
<a id="delete-api-admin-level-effect-data-id"></a>
#### DELETE /api/admin/level/effect-data/:id
| 項目 | 内容 |
|---|---|
| 概要 | 効果データを削除する（level 管理系）。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
### 4.9 スキル / スキルツリー（管理）

<a id="get-api-admin-skills-effects-titleid"></a>
#### GET /api/admin/skills/effects/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | 効果マスタ一覧を返す（skills 管理系）。 |
| 認証 | 管理者セッション + `dashboard:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "effects": [ { "id","effectKey","name","description","tags":[],"effectType","parameters" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | `/api/admin/level/effect-data/:titleId` と同系統データを扱うが、応答形状・認可リソースが異なる。 |
<a id="post-api-admin-skills-effects-titleid"></a>
#### POST /api/admin/skills/effects/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | 効果マスタを作成する。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "effectKey":"string(必須)","name":"string(必須)","effectType":"string(必須)","description"?:"string","tags"?:"string[]","parameters"?:"string(JSON)" }` |
| レスポンスデータ (200) | `{ "success": true, "id": "eff_..." }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400` |
<a id="put-api-admin-skills-effects-titleid-id"></a>
#### PUT /api/admin/skills/effects/:titleId/:id
| 項目 | 内容 |
|---|---|
| 概要 | 効果マスタを更新する。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId`, `id` |
| リクエストボディ | POST と同様 |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="delete-api-admin-skills-effects-titleid-id"></a>
#### DELETE /api/admin/skills/effects/:titleId/:id
| 項目 | 内容 |
|---|---|
| 概要 | 効果マスタを削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId`, `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="get-api-admin-skills-skills-titleid"></a>
#### GET /api/admin/skills/skills/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | スキル一覧を返す。 |
| 認証 | 管理者セッション + `dashboard:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "skills": [ { "id","skillKey","name","skillType","element","mpCost","cooldownSeconds","description","effectKey","levelTableKey","icon" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="post-api-admin-skills-skills-titleid"></a>
#### POST /api/admin/skills/skills/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | スキルを作成する。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "skillKey":"string(必須)","name":"string(必須)","skillType":"string(必須)","element"?:"string","mpCost"?:0,"cooldownSeconds"?:0,"description"?:"string","effectKey"?:"string","levelTableKey"?:"string","icon"?:"string" }` |
| レスポンスデータ (200) | `{ "success": true, "id": "sk_..." }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400` |
<a id="put-api-admin-skills-skills-titleid-id"></a>
#### PUT /api/admin/skills/skills/:titleId/:id
| 項目 | 内容 |
|---|---|
| 概要 | スキルを更新する。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId`, `id` |
| リクエストボディ | POST と同様 |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="delete-api-admin-skills-skills-titleid-id"></a>
#### DELETE /api/admin/skills/skills/:titleId/:id
| 項目 | 内容 |
|---|---|
| 概要 | スキルを削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId`, `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="get-api-admin-skills-trees-titleid"></a>
#### GET /api/admin/skills/trees/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | スキルツリー（DAG グラフ）一覧を返す。 |
| 認証 | 管理者セッション + `dashboard:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "trees": [ { "id","graphKey","name","description","tags":[],"version","nodes":[ { "nodeKey","name","skillKey","icon","x","y","unlockCostPoints","parentKeys":[] } ] } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | ノードの座標/コスト/icon 等は `dagNodes.description` に格納された JSON を展開して返す。 |
<a id="post-api-admin-skills-trees-titleid"></a>
#### POST /api/admin/skills/trees/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | スキルツリーを保存する（作成/更新。更新時は既存ノード・エッジを再構築）。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "id"?:"tree_...","graphKey":"string(必須)","name":"string(必須)","description"?:"string","tags"?:"string[]","version"?:1,"nodes":[ { "nodeKey","name","skillKey":null,"icon","x","y","unlockCostPoints","parentKeys":[] } ] }` |
| レスポンスデータ (200) | `{ "success": true, "id": "tree_..." }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400` |
<a id="delete-api-admin-skills-trees-titleid-id"></a>
#### DELETE /api/admin/skills/trees/:titleId/:id
| 項目 | 内容 |
|---|---|
| 概要 | スキルツリーを削除する（エッジ/ノード含む）。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId`, `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |

### 4.10 通貨管理（エコノミー）

通貨定義（`currency_definitions`）の管理。実際の残高増減は `services/economy.ts` の `applyCurrencyTransaction`（アカウントスコープ・paid/free分離・冪等キー対応）で扱うが、現時点でこのサービスを直接呼ぶ公開APIルートは未実装（管理画面/他機能からの内部利用を想定）。

<a id="get-api-admin-currency-titleid"></a>
#### GET /api/admin/currency/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | タイトル内の通貨定義一覧を返す。 |
| 認証 | 管理者セッション + `contents:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "currencies": [ { "id","titleId","currencyCode","name","description","balancePolicy","iconUrl","isActive","createdAt","updatedAt" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |

<a id="post-api-admin-currency-titleid"></a>
#### POST /api/admin/currency/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | 通貨定義を作成する。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "currencyCode":"string(必須)","name":"string(必須)","description"?:"string","balancePolicy"?:"free_first\|paid_only\|free_only"(既定 free_first),"iconUrl"?:"string|null","isActive"?:boolean(既定 true) }` |
| レスポンスデータ (200) | `{ "success": true, "currency": { ... } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（必須不足/不正値）, `409`（currencyCode重複） |

<a id="put-api-admin-currency-id"></a>
#### PUT /api/admin/currency/:id
| 項目 | 内容 |
|---|---|
| 概要 | 通貨定義を更新する。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `id` |
| リクエストボディ | POST と同様のフィールド（任意） |
| レスポンスデータ (200) | `{ "success": true, "currency": { ... } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `404`, `409` |

<a id="delete-api-admin-currency-id"></a>
#### DELETE /api/admin/currency/:id
| 項目 | 内容 |
|---|---|
| 概要 | 通貨定義を削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `404` |

### 4.11 ガチャ管理

<a id="get-api-admin-gacha-titleid"></a>
#### GET /api/admin/gacha/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | タイトル内のガチャ定義一覧を返す。 |
| 認証 | 管理者セッション + `contents:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "gachas": [ { "id","titleId","gachaKey","name","description","bundleId","currencyCode","singleCost","multiCosts":[{"count","cost"}],"isActive","createdAt","updatedAt" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |

<a id="post-api-admin-gacha-titleid"></a>
#### POST /api/admin/gacha/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | ガチャ定義を作成する。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "gachaKey":"string(必須)","name":"string(必須)","bundleId":"string(必須)","currencyCode":"string(必須)","singleCost":0,"description"?:"string","multiCosts"?":[{"count":10,"cost":900}],"isActive"?:boolean(既定 true) }` |
| レスポンスデータ (200) | `{ "success": true, "gacha": { ... } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（必須不足/不正値/bundle不存在）, `409`（gachaKey重複） |
| 詳細 | `multiCosts` は `count>=2` かつ `cost>=0` の整数のみ有効。`bundleId` は同一タイトル内の bundle である必要がある。 |

<a id="put-api-admin-gacha-id"></a>
#### PUT /api/admin/gacha/:id
| 項目 | 内容 |
|---|---|
| 概要 | ガチャ定義を更新する。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `id` |
| リクエストボディ | POST と同様のフィールド（任意） |
| レスポンスデータ (200) | `{ "success": true, "gacha": { ... } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `404`, `409` |

<a id="delete-api-admin-gacha-id"></a>
#### DELETE /api/admin/gacha/:id
| 項目 | 内容 |
|---|---|
| 概要 | ガチャ定義を削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `id` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `404` |

### 4.12 リーダーボード管理

<a id="get-api-admin-leaderboards-boards-titleid"></a>
#### GET /api/admin/leaderboards/boards/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | リーダーボード（ボード）定義一覧を返す。 |
| 認証 | 管理者セッション + `contents:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "boards": [ { "id","titleId","leaderboardName","displayName","description","sortOrder":"asc\|desc","recordMode":"append\|best","seasonKey","isArchived","createdAt","updatedAt","entryCount" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | `entryCount` は同一タイトル内の当該ボードのエントリ件数。 |

<a id="post-api-admin-leaderboards-boards-titleid"></a>
#### POST /api/admin/leaderboards/boards/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | リーダーボード（ボード）定義を作成する。 |
| 認証 | 管理者セッション + `contents:create` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "leaderboardName":"string(必須, /^[a-zA-Z0-9_.-]{1,64}$/)","displayName"?:"string","description"?:"string","sortOrder"?:"asc\|desc"(既定 desc),"recordMode"?:"append\|best"(既定 best),"seasonKey"?:"string|null" }` |
| レスポンスデータ (201) | `{ "success": true, "board": { ... } }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（必須不足/形式不正）, `409`（同名ボード既存） |

<a id="delete-api-admin-leaderboards-boards-titleid-leaderboardname"></a>
#### DELETE /api/admin/leaderboards/boards/:titleId/:leaderboardName
| 項目 | 内容 |
|---|---|
| 概要 | ボード定義とそのエントリを削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId`, `leaderboardName`（URLエンコード可） |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（leaderboardName不足） |
| 詳細 | エントリを先に削除してから定義を削除する。 |

<a id="get-api-admin-leaderboards-entries-titleid"></a>
#### GET /api/admin/leaderboards/entries/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | リーダーボードエントリ一覧を返す。 |
| 認証 | 管理者セッション + `contents:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| クエリパラメータ | `name`(任意, ボード名), `sort`(任意, `asc\|desc`), `limit`(任意, 1〜500, 既定100), `offset`(任意, 既定0) |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "entries": [ { "id","titleId","leaderboardName","playerId","playerDisplayName","score","metadata","createdAt","updatedAt" } ], "total": 0, "limit": 100, "offset": 0, "sort": "desc" }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | `name` 指定時はボード定義の `sortOrder` を既定ソートに使う（`sort` クエリで上書き可）。同点時は `updatedAt` 昇順、最後に `id` で安定化。 |

<a id="post-api-admin-leaderboards-entries-titleid"></a>
#### POST /api/admin/leaderboards/entries/:titleId
| 項目 | 内容 |
|---|---|
| 概要 | エントリを登録/更新する（APIのみ）。 |
| 認証 | 管理者セッション + `contents:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `titleId` |
| リクエストボディ | `{ "leaderboardName":"string(必須)","playerId":"string(必須)","score":0,"mode"?:"best\|always"(既定 best),"metadata"?:any(JSON化可能) }` |
| レスポンスデータ (200/201) | 下記参照 |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`（入力不正/プレイヤーが別タイトル）, `404`（ボード定義またはプレイヤー不存在） |
| 詳細 | `recordMode=append` のボードは常に新規行を追加。`recordMode=best` は1プレイヤー1行で、`mode=best` なら既存より良いスコアのみ更新、`mode=always` なら上書き。`sortOrder=asc` は小さいほど良い。 |

**レスポンスデータ例（bestモード・スキップ）**

```json
{ "success": true, "id": "...", "updated": false, "skipped": true, "reason": "Score is not better than current best.", "currentScore": 100 }
```

<a id="delete-api-admin-leaderboards-entries-entryid"></a>
#### DELETE /api/admin/leaderboards/entries/:entryId
| 項目 | 内容 |
|---|---|
| 概要 | エントリを削除する。 |
| 認証 | 管理者セッション + `contents:delete` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `entryId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `404` |

### 4.13 サポート管理（問い合わせ / 通報 / フィードバック）

<a id="get-api-admin-support-titleid-tickets"></a>
#### GET /api/admin/support/:titleId/tickets
| 項目 | 内容 |
|---|---|
| 概要 | タイトル内の問い合わせ一覧（メッセージ含む）を返す。 |
| 認証 | 管理者セッション + `users:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "tickets": [ { "id","titleId","playerId","playerName","dayKey","category","subject","status","priority","assignedToUserId","assigneeName","internalNote","createdAt","updatedAt","messages":[{"id","authorType","authorUserId","authorName","body","createdAt"}] } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| 詳細 | 日時は ISO 8601 文字列。 |
<a id="put-api-admin-support-tickets-ticketid"></a>
#### PUT /api/admin/support/tickets/:ticketId
| 項目 | 内容 |
|---|---|
| 概要 | 問い合わせの状態/優先度/担当/内部メモを更新する。 |
| 認証 | 管理者セッション + `users:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `ticketId`<br>- **リクエストボディ**（任意）: `{ "status":"open|in_progress|waiting|resolved|closed","priority":"low|medium|high|urgent","assignedToUserId":"string|null","internalNote":"string(〜2000文字)" }` |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `404` |
<a id="post-api-admin-support-tickets-ticketid-messages"></a>
#### POST /api/admin/support/tickets/:ticketId/messages
| 項目 | 内容 |
|---|---|
| 概要 | 問い合わせにスタッフ返信を追加する。 |
| 認証 | 管理者セッション + `users:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `ticketId` |
| リクエストボディ | `{ "body": "string(1〜5000文字)" }` |
| レスポンスデータ (200) | `{ "success": true, "messageId": "stm_..." }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `403`, `404` |
| 詳細 | 対象チケットが `open` の場合、返信と同時に `in_progress` へ更新する。 |
<a id="get-api-admin-support-titleid-reports"></a>
#### GET /api/admin/support/:titleId/reports
| 項目 | 内容 |
|---|---|
| 概要 | タイトル内の通報一覧を返す。 |
| 認証 | 管理者セッション + `users:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "reports": [ { "id","titleId","reporterPlayerId","reporterName","targetPlayerId","targetName","dayKey","reason","severity","status","summary","evidence","handledByUserId","handledByName","createdAt","updatedAt" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="put-api-admin-support-reports-reportid"></a>
#### PUT /api/admin/support/reports/:reportId
| 項目 | 内容 |
|---|---|
| 概要 | 通報の状態/重大度/担当を更新する。 |
| 認証 | 管理者セッション + `users:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `reportId`<br>- **リクエストボディ**（任意）: `{ "status":"new|investigating|action_taken|dismissed","severity":"low|medium|high|critical","handledByUserId":"string|null" }` |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `404` |
<a id="get-api-admin-support-titleid-feedback"></a>
#### GET /api/admin/support/:titleId/feedback
| 項目 | 内容 |
|---|---|
| 概要 | タイトル内のフィードバック一覧を返す。 |
| 認証 | 管理者セッション + `users:read` |
| リクエストヘッダー | セッション Cookie |
| パスパラメータ | `titleId` |
| リクエストボディ | なし |
| レスポンスデータ (200) | `{ "success": true, "feedback": [ { "id","titleId","playerId","playerName","dayKey","type","feedbackTitle","body","rating","status","adminNote","linkedIssue","createdAt","updatedAt" } ] }` |
| レスポンスヘッダー | `Content-Type: application/json` |
<a id="put-api-admin-support-feedback-feedbackid"></a>
#### PUT /api/admin/support/feedback/:feedbackId
| 項目 | 内容 |
|---|---|
| 概要 | フィードバックの状態/メモ/関連Issueを更新する。 |
| 認証 | 管理者セッション + `users:update` |
| リクエストヘッダー | セッション Cookie, `Content-Type: application/json` |
| パスパラメータ | `feedbackId`<br>- **リクエストボディ**（任意）: `{ "status":"new|reviewing|planned|done|declined","adminNote":"string(〜2000文字)","linkedIssue":"string(〜200文字)" }` |
| レスポンスデータ (200) | `{ "success": true }` |
| レスポンスヘッダー | `Content-Type: application/json` |
| エラー | `400`, `404` |

---

## 5. 実装上の注意（現状）

- **認証の一貫性差**: クライアント向け UserData/TitleData（`/userdata`, `/readonly`, `/titledata`, `/title_readonly`）は Bearer JWT を検証するが、`playerApi` のようなタイトル API キー検証ミドルウェアは掛かっていない。`get_player_info` / friend / support / create_player / delete_player は API キーも検証する。
- **API キー仕様の差**: クライアント系は `secretKey` 平文比較 + `expiry`（YYYY-MM-DD）判定。サーバー系は SHA-256 + timing-safe 比較 + `expiresAt`（epoch ms）判定。設定フォーマットの互換性に注意。
- **レスポンス形式の差**: v1 は統一 envelope、管理 API は `{error}` / `{success}` / 独自形が混在する。
- **副作用のあるGET**: `GET /api/admin/groups/:titleId` はギルド0件時にシードデータを作成する場合がある。`GET /api/admin/master/items/:titleId` も0件時にデフォルトデータを挿入する。
- **未マウントのファイル**: `src/server/admin/users.ts` は存在するが空で、ルーターにも未マウント。
- **Better Auth の詳細パス**: `/api/auth/*` 配下の具体的エンドポイントは Better Auth の設定に依存するため本書では列挙していない。

---

## 変更履歴（本ドキュメント）

| 日付 | 内容 |
|---|---|
| 2026-12-26 | 初版作成。現行実装（`src/server/api/**`, `src/server/admin/**`）からエンドポイントを棚卸しして記載。 |
