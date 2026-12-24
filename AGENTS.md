# AGENTS.md

本プロジェクトに参加するAI Agentおよび開発者向けの基本指示書。実装時は本書を基本方針として遵守する。仕様が未確定の項目は独断で確定せず、既存設計との整合性を確認する(§18.3)。

## 本書の位置づけと保守

開発初期のため、設計は今後も大きく変わる。本書は設計変更に追従して更新し続ける前提で運用する。

- **書く内容:** 方針、用語、不変条件、禁止事項、判断の根拠が必要な決定。フィールド一覧やAPI詳細など、コードから分かる事項は書かない(陳腐化を避ける)。
- **正(Source of Truth):** データモデルの詳細は `game-schema.ts`(DBスキーマ)・`game-dto.ts` / `admin-dto.ts`(DTO)、API詳細はOpenAPI。本書とコードが食い違う場合、どちらかに黙って合わせず、差異を報告して正を確認する。
- **更新:** 設計・方針を変える変更では、同じ変更内で本書の該当節も更新する。決定した未確定事項(§19)は本文へ移し、§19から削除する。方針自体を変える更新は人間の確認を得る。
- **暫定表記:** 確定していない決定には「(暫定)」を付け、確定したら外す。
- 末尾の変更履歴に、更新内容を1行で残す。

---

# 1. プロジェクト概要

PlayFabやNakamaのような、ゲーム開発に特化した汎用バックエンドを自作する。Cloudflare Workers上で動作させ、低コスト・低運用負荷とする。管理ダッシュボードも同一プロジェクト(同一Worker・単一リポジトリ)に構築する。

- 特定のゲームタイトル・ゲームエンジンに依存しない。Unity、Phaser、Unreal Engine、Godotなど、HTTP通信できるあらゆるクライアントから利用できる。
- 通信はHTTP/JSON、APIはREST。クライアント専用SDKは必須としない(OpenAPIから各言語向けSDKを生成・提供できる構成にする)。
- ゲームの重要なデータと処理はサーバー側で管理する。
- 認証はBetter Authに統一し、DBはCloudflare D1を使う。
- 将来の拡張と保守性を重視し、不必要に複雑な構成や過剰な抽象化を避ける。

---

# 2. 技術スタック

| 領域 | 技術 |
|---|---|
| フロントエンド | React, Vite, TypeScript(管理ダッシュボード) |
| バックエンド | Hono(REST API), TypeScript, Zod(入力検証・スキーマ), OpenAPI(API仕様) |
| DB | Cloudflare D1, Drizzle ORM, Drizzle Kit(マイグレーション) |
| 認証 | Better Auth(プレイヤーと管理者の共通基盤) |
| Cloudflare | Workers(実行), D1(DB), KV(キャッシュ), R2(ファイル), Queues(非同期処理), Cron Triggers(定期処理の起動), Workflows(※) |
| 開発・運用 | Wrangler, GitHub Actions(CI/CD), Vitest |

※ Workflowsは、Queuesや通常のジョブ処理で管理しにくい長時間・複数段階の処理が必要になった場合のみ導入する。

---

# 3. アプリケーション構成

## 3.1 構成とURL

React + Vite + Honoを同一プロジェクトに配置し、同一Workerから同一オリジンで提供する。処理は `routes → services → repositories → Drizzle → D1/KV/R2/Queues` の層で構成し、認証はBetter Authが担う。

| パス | 用途 |
|---|---|
| `/` | 管理ダッシュボード |
| `/api/v1/*` | プレイヤー向けゲームAPI |
| `/api/admin/*` | 管理者向けAPI |
| `/api/auth/*` | Better Auth認証API |

## 3.2 ディレクトリ構成

```text
src/
  client/    # React管理画面 (components, features, hooks, lib, pages, main.tsx)
  server/    # Hono (routes/{auth,game,admin}, middleware, services, repositories, jobs, index.ts)
    db/      # DBスキーマ・接続 (auth-schema.ts, game-schema.ts, index.ts)
  shared/    # クライアント・サーバー共有 (schemas, types, constants)
  index.ts   # Workerエントリーポイント
migrations/  public/  tests/  docs/
package.json  tsconfig.json  vite.config.ts  wrangler.jsonc  .dev.vars.example  AGENTS.md
```

Vite・Cloudflareプラグインの構成に合わせて調整してよいが、責務の分離は維持する。

## 3.3 責務分離

- `client`:管理画面の表示と操作 / `server`:HTTP API・認証・認可・業務処理・DB(`server/db`:スキーマ・接続) / `shared`:共有してよい型・定数・Zodスキーマ
- Reactからは、DBやサーバー内部のモジュールを直接参照しない。クライアントに公開してよい情報とサーバー専用情報を明確に区別する。

---

# 4. 認証・ユーザー管理

## 4.1 認証基盤

Better Authを唯一の認証基盤とし、プレイヤーと管理者で共通のセッション管理を使う。想定する方式は、メール/パスワード、SNS(Google・Appleなど)、パスキー、匿名(ゲスト)で、必要に応じて有効化する。プラグイン・プロバイダーの組み合わせは、Workers + D1環境で動作検証する。

## 4.2 プレイヤー認証

- Bearer Tokenを標準とする(`Authorization: Bearer <session-token>`)。ブラウザゲームもBearerを基本とし、Cookieの利用を必須にしない。
- ゲームエンジンやSDKに依存する認証処理を実装しない。
- ブラウザでのトークン保存はXSSによる漏洩リスクを考慮して選択する。localStorageへの無条件な平文保存を標準仕様にしない。

## 4.3 管理者認証

HttpOnly Cookieによるセッション認証を標準とする(同一オリジン)。Cookieには Secure・HttpOnly・適切なSameSite を設定し、CSRF対策を実装する。

## 4.4 UserとPlayerの分離

Better AuthのUserとゲーム内Playerは別の概念とする。認証情報とゲームデータを直接結び付けず、ゲーム内では独自のPlayer IDを使う。基本関係は「Better Auth User 1 : N Game Player」で、**同一タイトル・同一アカウントで複数Playerを許可**する（`(title_id, user_id)` は一意にしない）。PlayerはInventory・VirtualCurrency・Skill・User Data・Mission・Achievement・Guildなどを所有する主体(アクター)である。認証プロバイダーを将来変更しても、Player IDとゲームデータを維持できる構造にする。

## 4.5 アカウント連携

匿名ユーザーから通常アカウントへの移行をサポートする(SNS・メールなどの認証情報を追加)。連携時は既存のPlayer IDとゲームデータの維持を原則とする。Better AuthのAnonymous Pluginはリンク時に匿名ユーザーを削除する動作などがあるため、挙動を確認し、データが失われないよう必要ならリンク処理を拡張する。

## 4.6 ロール

| ロール | 用途 |
|---|---|
| `root` | 全権限 |
| `senior_staff` | 上級管理者 |
| `staff` | 一般運営スタッフ |
| `user` | 一般ユーザー |

管理者ロールとプレイヤーの権限は明確に分離する。ロール判定は必ずサーバー側で行う(§12.2)。

- ロールは `user.role`(text、enum制約なし)に格納する。`root` は部分ユニーク索引により全体で1ユーザーのみ。
- スタッフ昇格申請は、履歴(`staff_approval_requests`)と、現在のPending申請(`user.requested_role`)の二重構造(暫定)。Pendingが存在する ⇔ `user.requested_role` が非null。承認時は `user.role` の更新と `requested_role` のnull化を同一トランザクションで行う。1ユーザーにつきPendingは1件まで。

---

# 5. ゲームAPI

## 5.1 設計

- HTTP/JSON、REST。パスは `/api/v1/` で、バージョンを付ける。
- HTTPステータスコードを適切に使い、入力はZodで検証し、認証・認可はミドルウェアで実装する。
- API仕様はOpenAPIで管理し、ドキュメント、APIテスト、SDK生成、レビュー、将来の外部公開に使う。SDKはREST APIの薄いラッパーとし、利用を必須にしない。

## 5.2 レスポンス形式

統一形式を使う。エラーコードは機械判定可能な固定値とし、内部の例外情報やスタックトレースは公開しない。

```json
{ "success": true, "data": {} }
{ "success": false, "error": { "code": "INVALID_REQUEST", "message": "Invalid request." } }
```

## 5.3 CORS

異なるオリジンからのアクセスを想定し、許可Originを管理できる構造にする(必要ならゲームタイトルごとに登録)。

- 全Originの無条件許可、許可Originの無条件な反射をしない。Authorizationヘッダーを許可し、OPTIONSのプリフライトに対応する。
- CORSはブラウザのアクセス制御であり、認証・認可の代替ではない。ネイティブクライアントはCORSの制約を受けないが、同じ認証・認可を必須とする。

---

# 6. ゲーム共通機能

## 6.1 用語・主要概念

- **Player**:データ・インベントリ・スキルを所有する主体(アクター)。Better Auth Userとは別概念(§4.4)。
- **Item**:インベントリに保存されるもの全般。武器・消耗品・素材・ゲーム内通貨(ゴールド等、`Currency`)・ガチャで集めるキャラクター個体(`Character`)を含む。定義(`ItemDefinition`、マスタ)と所持(`InventoryItem`、プレイヤーごとの状態)を分離する。
- **VirtualCurrency**:課金通貨(有償/無償を分離)。ItemのCurrency(ゲーム内通貨)とは意味も管理も別物で、取引台帳で管理する。InventoryServiceはItem全般(ゴールド含む)、EconomyServiceはVirtualCurrencyを扱う。
- **LevelTable**:レベル成長の定義(マスタ)。継承ではなく参照で関連付ける。Player・Guildはタイトル共通の規約キー(`player` / `guild`)で、Item・Skillは定義ごとの `levelTableId` で参照する。

## 6.2 機能一覧

以下を共通バックエンドとして提供する。

- **アカウント・プレイヤー**:プレイヤー情報、アカウント連携、状態、BAN・利用停止(プレイヤー単位は `player_bans` の履歴、アカウント単位はBetter Authの `user.banned` 等)、検索、管理画面からの編集
- **マスターデータ**(タイトル単位):Item(Weapon・Consumable・Material・Currency・Character)、LevelTable、Skill、Equipment(装備スロット等のモデルは未確定)、Enemy、Stage、Recipe、Shop、Reward Table、Mission、Event。必要に応じてバージョン管理・公開状態管理を導入する。
- **User Data / Title Data**:§7
- **Inventory**:所持数、追加、消費、削除、一覧(ゴールド等のゲーム内通貨・キャラクター個体を含む)
- **Economy**(VirtualCurrency):課金通貨の管理、増減、取引履歴(台帳)、残高。増減はサーバー側のみで行い、クライアントから残高を直接変更させない。
- **Reward**:報酬テーブル、抽選、配布、配布履歴。抽選・付与の結果はサーバーで確定する。
- **Mission / Achievement**:管理、進捗、達成判定、報酬受取、実績
- **Login Bonus**:設定、日次・連続ログイン、報酬受取
- **Event**:設定、開催期間、報酬、進捗
- **Friend / Guild**:フレンド管理、ギルドの作成・参加・メンバー・権限・掲示板。リアルタイムチャットは対象外とし、非同期の掲示板方式とする。
- **Leaderboard**:登録、取得、順位、シーズン
- **Mail / Notice**:メール(本体とプレイヤー別の既読・受取状態を分離)、報酬添付(ItemまたはVirtualCurrency)、一括配布、お知らせ
- **Custom API**:§8

---

# 7. Title Data / User Data

PlayFabのTitle Data / User Dataに相当する汎用KVストレージ。保存先はD1、ValueはJSON(文字列として保存)。

**User Data**(プレイヤー単位)は、読み取り権限と書き込み権限を別々に持つ。

| 項目 | 値 | 意味 |
|---|---|---|
| 読み取り | `Public` | 他プレイヤーも読める |
| 読み取り | `Private` | 本人のみ |
| 読み取り | `Internal` | サーバー・管理画面のみ(クライアントには非公開) |
| 書き込み | `Client` | 本人のクライアントから書ける |
| 書き込み | `Server` | サーバー・管理画面のみ |

既定は最小権限(読み取り `Private`、書き込み `Server`)(暫定)。

**Title Data**(タイトル単位)の読み取り権限は `Public` / `Internal` のみ(既定 `Public`)。書き込みは常にサーバー・管理画面のみ。

- Internalデータは、クライアント向けAPIに絶対に公開しない。
- 属性は Key, Value, 権限, Updated At。User DataはVersionも持つ(楽観的排他制御)。
- 一意制約:Title Dataは `(title_id, key)`、User Dataは `(player_id, key)`。
- ZodでValueを検証し、最大サイズを設定する。必要に応じてKVキャッシュを使う。
- 通貨・インベントリ・購入履歴など整合性が重要な構造化データは汎用KVに保存せず、専用テーブルと専用サービスで管理する。
---

# 8. Custom API

PlayFab CloudScriptに相当する、ゲーム固有のサーバー処理。

- TypeScriptモジュールとして開発・ビルド・デプロイし、バックエンド本体と同じWorkerに組み込む。任意コードのアップロード・動的実行は行わない。
- PlayerService、InventoryService、EconomyService、RewardService、MissionService、EventServiceなどの共通サービスをDI等で渡す。DBの直接操作は原則避ける。
- 入力をZodで検証し、認証・認可を実施し、副作用を明確にする。冪等性が必要な処理には冪等性キーを使い、例外処理を行い、必要に応じて実行ログを記録する。

---

# 9. Cron / Queues / Jobs

## 9.1 基本方針

- 定期処理はCron Triggersで起動する。頻度は基本的に1時間に1回で、指定時刻ぴったりの実行は保証しない。
- 大量・全ユーザー向け処理はCron内で直接実行せず、Queuesに委譲する。全ユーザー向けの報酬配布などはチャンク単位で順次処理する(初期チャンクサイズは100〜500ユーザー程度を仮の目安とし、実測で決定)。
- 流れ:`Cron → Job作成 → Chunk作成 → Queues → Chunk処理 → DB更新 → 進捗更新`

## 9.2 Job管理

JobとJob Chunkを管理する。最低限、Job ID, Job Type, Status, Created/Started/Completed At, Total/Processed/Failed Count, Error Informationを持ち、Chunk単位でも処理状態を管理する。

必須要件:冪等性、重複起動防止、リトライ、Dead Letter Queue、失敗Chunkの再実行、キャンセル、進捗管理、エラー記録。

## 9.3 定期更新

日次ミッションやログインボーナスなどは、全ユーザーの一括更新を避け、ログイン時に必要な更新を行う遅延更新方式を基本とする。DBの日時はUTCで管理し、ゲーム内日付の切り替えはゲーム単位のタイムゾーンと日付変更時刻を考慮する。

---

# 10. 管理ダッシュボード

React + Viteで実装し、Honoの管理API(`/api/admin/`)を通じてデータを取得・更新する。

想定機能:管理者ログイン・権限管理、プレイヤー検索・確認・BAN、マスターデータ、Title Data / User Data、インベントリ、通貨、報酬配布、イベント、ミッション、ギルド、メール配信、お知らせ、Job管理、実行ログ、操作履歴。

セキュリティ:
- 管理APIは管理者セッションとロールによる認可を必須とし、プレイヤー向けAPIと同じ認可ミドルウェアで処理しない。
- CSRF対策を行い、重要操作は実行者と内容を監査ログに記録する。
- 未認証のユーザーに管理情報を返さない。

---

# 11. データベース設計

- D1 + Drizzle。スキーマはTypeScriptで管理し、Drizzle Kitでマイグレーションを作成する。
- 設計原則:テーブルの責務を明確にする。適切なPK・FK・UNIQUE制約を設定し、検索・結合カラムにインデックスを張る。更新頻度とデータ量を考慮し、JSONは用途を明確にして使い、整合性が重要なデータは専用テーブルで管理する。日時はUTC(epoch ms)で保存する(§11「現行データモデルの規約」)。
- Better Authが管理する認証テーブルは、Better Authの仕様に従う。独自に変更する場合は互換性を確認する。
- PlayerはBetter Auth Userとは独立して管理し、UserとPlayerを関連付ける。将来、複数の認証プロバイダーや認証基盤を使えるよう、認証IDとPlayer IDを分離する。

## 現行データモデルの規約

- **認証側:** `auth-schema.ts`(Better Auth管理)は変更せず、DTO・ゲーム側を合わせる。認証テーブルの行型は `$inferSelect` から導出し、手書きしない。
- **日時:** epoch ms(integer)で保存する。ゲーム側は `mode: "number"`(TS側 `EpochMs`)、認証側は `timestamp_ms`(TS側 `Date`)だが保存形式は同じ。認証側の行型をAPI応答にそのまま載せず、必要な項目だけ選んで `EpochMs` に変換したDTOを使う。
- **型:** サーバーが検証する文字列は閉じたunion(`as const` 配列から導出し、Zodと共有する)。DB上はtextで、検証はアプリ層。JSON列はtextで保存し、DTO上は `JsonValue`、変換はRepository層で行う。
- **定義と状態の分離:** マスタ(定義)とプレイヤー所有の状態は別エンティティにする(`ItemDefinition` / `InventoryItem`、`Skill` / `PlayerSkill`、`Mail` / `PlayerMailState`)。
- **LevelTable:** ヘッダと行を別テーブルで持つ。経験値は累積値(`cumulativeExp`、level 1 は0、単調増加)で統一する(暫定)。`params` は安定した `key` の `Record<string, number>` とし、数値は `params`、数値で表せない特殊効果のみ `effects`(`type` ごとのスキーマをZodで検証)に置く。書き込み時に、行の欠番・重複がないこと、`cumulativeExp` の単調増加、`params` のキー集合と範囲(`paramDefs` の min/max)、`effects` の型をアプリ層で検証する(DBでは表現できない)。
- **Item / Inventory:** `itemType` は挙動を決める閉じたunion、表示・検索用は `category` / `tags`(自由)。stackable は `itemInstanceId = ${playerId}:${itemId}`(決定的)とし、UNIQUE制約で1行に集約して `ON CONFLICT` でアトミックに加算する(暫定)。非stackableは個体ごとに一意IDで `quantity = 1`。`quantity >= 0` を維持する。レベルを持つ定義の個体は `level` / `exp` を持つ(なければ両方null)。`inventories.item_id` にFKはなく(titleIdを持たないため)、付与時に定義の存在をアプリ層で検証する。
- **VirtualCurrency:** `(player_id, currency_code)` 一意、`version` による楽観ロック。取引台帳は `(player_id, idempotency_key)` 一意の冪等キーを持つ。
- **Skill:** `mp_cost` / `cooldown_seconds` は基準値で、LevelTableに同名キー(`mpCost` / `cooldownSeconds`)があればそのレベルの値で上書きする。`effect_data` は基準効果、レベル行の `effects` は基準効果に追加適用する(暫定)。
- **Mail:** 個別宛は送信時、全体配信(`target_player_id` がnull)は初回参照時に、プレイヤー別状態の行を作成する。
- **DAG:** グラフ単位でバージョン管理し、ノード・エッジの書き込み時に循環検出をアプリ層で行う。

---

# 12. セキュリティ

## 12.1 基本原則

クライアントは信用しない。重要なデータと処理はサーバー側で検証・確定する。

## 12.2 入力検証・認証・認可

- 外部入力はすべてZodで検証する(APIリクエスト、クエリ・URLパラメーター、Custom API入力、管理画面からの更新データ)。
- プレイヤーAPIはプレイヤー認証、管理APIは管理者認証を必須とする。
- 対象プレイヤーは認証セッションから特定し、クライアントから受け取ったプレイヤーIDを認可の根拠にしない。
- ロール・権限、BAN・利用停止状態をサーバー側で検証する。クライアント側の表示制御だけで認可を成立させない。

## 12.3 ゲームデータ

通貨残高、インベントリ、購入履歴、報酬受取履歴、ガチャ抽選結果、重要なゲーム進行状態は、クライアントから直接変更させず、サーバー側のサービスで更新する。

## 12.4 トークン・シークレット

- セッショントークンをログに出力せず、URLクエリに含めない。HTTPSを必須とし、有効期限・失効を考慮する。
- APIキー・秘密鍵などをソースコードに直接記述しない。ローカルは `.dev.vars`(Git管理外)で管理し、公開リポジトリには `.dev.vars.example` を用意する。本番はCloudflare Secretsで管理する。

---

# 13. パフォーマンス・運用

- 初期の設計目標:通常時100〜1,000 RPS、瞬間ピーク10,000 RPS、リクエストボディ基本1KB未満。実性能はD1の制約・クエリ・インデックス・Worker実行時間に依存するため、負荷試験の実測で調整する。
- KVはキャッシュ用途とし、整合性が重要なデータをKVだけで管理しない。有効期限と更新・無効化方針を明確にする。
- 必要な処理ログ・エラー情報を記録する。トークンやパスワードなどの機密情報は記録しない。
- 時間のかかる処理・大量処理はQueuesに委譲し、Workerの実行時間とD1の制約を考慮して適切な単位に分割する。

---

# 14. 実装対象外(初期段階)

WebSocketによるリアルタイム通信(チャット、マッチング、ロビー、対戦)、ゲームエンジン固有の専用サーバー、任意コードのアップロード・動的実行。必要になった場合は、既存のREST APIや非同期処理との責務を整理してから導入を検討する。

---

# 15. コーディング規約

- **共通**:TypeScript `strict`。`any`と不必要な型アサーションを避ける。役割が分かる命名をする。不要な抽象化を避け、重複は適切に共通化する。エラー処理を省略しない。コメントは処理の繰り返しではなく設計意図を書く。
- **React**:機能単位でコンポーネントを分割し、UIとAPI通信を分離する。サーバー専用モジュールをimportしない。API型は共有スキーマまたはOpenAPIを使う。
- **Hono**:ルートごとに責務を分離し、認証・認可はミドルウェアで実装する。ハンドラーに複雑な業務ロジックを書かず、業務はService、DBアクセスはRepositoryに置く。HTTPの入出力と業務処理を分離する。
- **Drizzle**:スキーマを一元管理し、マイグレーションを必ず作成する。本番DBを直接変更しない。インデックス・制約を適切に設定し、DBの内部構造をそのままAPIレスポンスにしない。
- **Zod**:共有スキーマを使ってよいが、DB内部のスキーマとAPI入力スキーマを混同せず、クライアントに公開してよいものだけ共有する。
- **非同期**:適切にawaitし、未処理のPromiseを放置しない。リトライ可能な処理と不可能な処理を区別し、重複実行を考慮して冪等性を確保する。

---

# 16. テスト(Vitest)

- **Unit**:Service, Repository, バリデーション, 業務ロジック, 権限判定
- **API**:認証, 認可, 入力検証, 正常系・異常系, エラーレスポンス, CORS
- **統合**:D1, Better Auth, Queues, Cron, Job
- **重点項目**:匿名ユーザー作成、SNSアカウント連携、連携後のPlayer ID維持、Bearer Token認証、管理者Cookie認証、管理者ロールによるアクセス制御、Internal User Dataの非公開、通貨・インベントリの整合性、Jobの重複実行防止、報酬配布の冪等性、LevelTableの書き込み検証、stackableアイテムの1行集約と数量の非負、VirtualCurrencyの冪等・楽観ロック、メールの既読・受取状態、PlayerBanの判定、スタッフ申請と `user.requested_role` の整合

---

# 17. 開発ロードマップ

依存関係や開発状況に応じて順序を変更してよい。

1. **基盤**:React + Vite + Hono統合、Workers設定、D1・Drizzle、Better Auth導入、CI/CD、テスト環境
2. **認証・ユーザー**:匿名・メール・SNS・パスキー認証、Bearer / 管理者Cookie認証、Player管理、ロール・権限
3. **ゲーム共通機能**:Title Data, User Data, Inventory, Economy, Reward, Mission, Achievement, Login Bonus, Event
4. **非同期処理**:Cron, Queues, Job管理, Chunk処理, リトライ, DLQ, 進捗管理
5. **管理ダッシュボード**:ログイン、プレイヤー・マスターデータ管理、報酬配布、イベント、Job管理、ログ・監査履歴
6. **追加機能**:Friend, Guild, Leaderboard, Mail, Notice, Custom API, OpenAPIドキュメント, SDK生成

---

# 18. AI Agent向け指示

## 18.1 基本方針

保守性・拡張性・セキュリティを重視し、動作するだけでなく長期的に維持できる設計を優先する。

## 18.2 実装前

既存のコードとディレクトリ構成、package.json、DBスキーマ、API仕様、関連する設計ドキュメント、本書との整合性を確認する。既存実装を確認せずに同じ機能を重複実装しない。

## 18.3 仕様が未確定の場合

重要な設計は独断で確定せず、選択肢・各メリット・デメリット・推奨案・推奨理由を提示する。小規模な実装上の判断は、既存設計との整合性を優先して合理的に決めてよい。

## 18.4 変更時

既存の機能・APIに影響する変更は影響範囲を確認する。DBスキーマ変更にはマイグレーション、API仕様変更にはOpenAPI更新、認証・認可の変更には関連テストの追加・更新を伴わせる。設計・方針を変える変更では、本書の該当節も同時に更新する。

## 18.5 実装後

可能な限り、型チェック、Lint、Unit Test、API Test、ビルド、必要に応じてDBマイグレーション確認を実施する。実行できなかったものは明記する。

## 18.6 禁止事項

- 秘密情報をソースコードに記述しない。`.dev.vars` などをGitに追加しない。
- `auth-schema.ts`(Better Auth管理)を変更しない。認証側に合わせてDTO・ゲーム側を調整する。
- 認証・認可をクライアント側だけで実装しない。クライアントから送られた重要なゲームデータを無条件に信用しない。
- Internalデータをクライアントに公開しない。
- 冪等性が必要な処理を、重複実行可能なまま実装しない。
- 既存のDBデータを破壊する変更を無断で実施しない。
- 要件にない大規模なリファクタリングを勝手に行わない。
- 不明な仕様を事実として扱わない。

---

# 19. 未確定事項

必要になった段階で、公式ドキュメントと実際の動作検証をもとに決定する。

- Better AuthのAnonymous PluginとBearer Pluginの組み合わせ
- SNS認証プロバイダーごとのネイティブ認証・ID Token連携方式
- 匿名アカウントから通常アカウントへの安全な移行処理
- セッショントークンの有効期間・更新方式、ブラウザクライアントのトークン保管方式
- 管理者・プレイヤーのロール・権限の詳細
- ゲームタイトルごとのデータ分離方式
- Title Data / User Dataの最大サイズ
- APIレート制限、CORS許可Originの管理方式
- Jobの具体的なテーブル設計、Chunkサイズとリトライ回数
- OpenAPI仕様の生成・管理方法、SDKの生成・配布方式
- Cloudflare各サービスの利用制限に対する実測・負荷試験
- Equipment(装備スロット)のモデル
- ガチャの重複入手の扱い(別個体として保持するか、変換するか)
- LevelTableの `effects` の種類(`type`)と各payloadのスキーマ
- 有償通貨の法的要件(日本の資金決済法など)と、返金・会計に伴う有償分のロット管理の要否
- `players.user_id` の削除方針(現状は cascade。通貨台帳などの履歴ごと消えるため、restrictや論理削除を検討)
- VirtualCurrencyの名称(課金通貨のみを指す。PlayFabではゴールド等も含む一般概念のため、改名の要否)

---

# 20. 最重要設計原則

1. **クライアント非依存**:ゲームエンジンに依存しないHTTP/JSON REST APIを提供する。
2. **認証の一元化**:Better Authをプレイヤー・管理者共通の認証基盤とする。
3. **責務の分離**:認証、ゲームAPI、管理API、業務ロジック、DBアクセスを分離する。
4. **サーバー権威**:重要なゲームデータと処理はサーバーで確定する。
5. **データ整合性**:通貨・インベントリ・報酬などは専用の処理とデータ構造で管理する。
6. **冪等性**:報酬配布や非同期処理の重複実行を防ぐ。
7. **保守性**:単一リポジトリ・単一Workerを維持しつつ、内部モジュールの責務を分離する。
8. **拡張性**:将来、WorkerやクライアントSDKを分離・追加できる構造にする。
9. **セキュリティ**:クライアントを信用せず、認証・認可・入力検証をサーバー側で徹底する。
10. **過剰設計の回避**:初期は必要な機能に集中し、必要になった機能を段階的に追加する。

---

# 変更履歴

| 日付 | 内容 |
|---|---|
| 2026-12-17 | 内容を圧縮。現行データモデル(Item統合、LevelTable、VirtualCurrencyの分離、User Dataの権限2軸、PlayerBan履歴、Player 1:N、`auth-schema.ts` 不変)を反映。保守ルールと「(暫定)」表記を追加。 |
| 2026-12-24 | 同一タイトル・同一アカウントで複数Playerを許可する方針に変更（`(title_id,user_id)` の一意制約を撤廃）。`/api/v1` にプレイヤー作成/ソフトデリートAPIを追加。 |