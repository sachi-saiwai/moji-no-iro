# 文字の色を知りたいっ！

## 手元で確認する

```sh
npm install
npm run dev
```

Firebase 設定を読み込まない状態では、ニックネーム・確定色・ランキングは同じブラウザに保存されます。設定済みの Firebase に接続する場合は `npm run dev -- --mode firebase` を使います。

正式な Illustrator 書き出しの SVG は `src/assets/logo.svg` に配置すると表示されます。初期状態では `src/assets/wordmark.png` のロゴを使っています。

## 小塚ゴシック Pr6N

サイト全体で小塚ゴシック Pr6N を指定しています。`index.html` に Adobe Fonts の Web プロジェクト `wth6oop` の埋め込みコードを組み込んでいます。

## GitHub と Vercel で公開する

1. GitHub にはコード、`package-lock.json`、`joyo-kanji.json`、ロゴ、`firestore.rules`、`vercel.json`、空のひな形 `.env.example` を含めます。値入りの `.env.firebase.local` などの環境設定ファイルは Git の除外対象です。
2. Vercel にリポジトリを取り込みます。ビルド設定と、管理画面 `/admin` への直接アクセスに必要なルールは `vercel.json` にあります。
3. Vercel の本番ビルドは、環境変数がなければ `firebase-web-config.json` にある `moji-no-iro` の公開 Web SDK 設定を使います。別プロジェクトに接続する場合は、Vercel の **Settings → Environment Variables** に `VITE_FIREBASE_API_KEY`、`VITE_FIREBASE_AUTH_DOMAIN`、`VITE_FIREBASE_PROJECT_ID`、`VITE_FIREBASE_APP_ID` をセットで登録します。管理者UIDは Firestore の `settings/admin` に置き、サービスアカウントの鍵やログイン用トークンはフロントエンド環境変数に入れません。
4. Firebase Authentication の **設定 → 承認済みドメイン** に、実際の Vercel ホスト名を追加します。`VITE_FIREBASE_AUTH_DOMAIN` には既存の Firebase 設定値を使用します。
5. Vercel のURLを開き、初回登録・色の確定・ランキングと、`/admin` の Google ログインを別ブラウザで確認します。同じ Firebase プロジェクトを使うため、色とランキングは Firebase Hosting と共有されます。参加者の匿名ログインはドメインごとに保持されます。

Vercel のプレビュービルドは環境変数がなければブラウザ内保存を使います。Firestore と接続したプレビューが必要な場合は、Vercel の Preview 環境変数にテスト用 Firebase プロジェクトの設定を登録します。Firestore のルールは Firebase 側で管理し、Vercel のデプロイとは別に反映します。

## Firebase を運用する

1. Firebase のウェブアプリ設定を `.env.example` に沿って `.env.firebase.local` に入れます。Firestore のデフォルトデータベースと Authentication の「匿名」「Google」を有効にします。公開ホストと、ローカル確認に使う場合は `localhost` を承認済みドメインに追加します。
2. 管理者が `/admin` で一度 Google ログインします。制作者本人の Authentication UID を確認し、Firestore の `settings/admin` に `uid` フィールドとして登録します。追加の管理者は同じドキュメントの `additionalUids` 配列に登録します。一覧を取得するには、Googleログインと登録済みUIDの一致が必要です。
3. `scripts/seed-firestore.mjs` の `seedWrites` を使うか、権限を持つ運用者が同等の内容で `master/kanji`、`master/hiragana`、`master/katakana` に文字IDの配列 `ids` を投入します。文字IDは Unicode コードポイントの前に `u` を付けた小文字16進数です。この再投入は `colors` や `ranking` を変更しません。
4. 対象プロジェクトを指定してデプロイします。Hosting ビルドは `.env.firebase.local` を利用します。

```sh
firebase deploy --project moji-no-iro --only firestore:rules,hosting
```

ブラウザのトランザクションは確定記録・出題用の状態・参加者の得点・再送用の受付記録をまとめて保存します。Security Rules が文字マスター、HSV の明度100%に相当する色、最初の確定、加点条件を検証します。公開ランキングに保存する項目はニックネームと件数です。確定色の読み取りは登録済みの管理者に限ります。

ランキングは1回に10人を読み込みます。出題では確定済みの文字IDをブラウザに記憶し、全体の進捗の取得は種類ごとに約1分間隔に抑えます。

### 進捗インデックスの移行

本番で `VITE_FIREBASE_PROGRESS_INDEX=true` を設定する前に、運用者の権限で `scripts/progress-backfill.mjs` の `progressWrites` を使って移行します。まず `ready=false` で空の進捗ドキュメント12件を作成します。続いて新しい `firestore.rules` を配備し、既存の `confirmed` の全ページからドキュメントIDと `kind` を取得して `ready=true` で追加します。後者は確定済みIDをマージし、既存の色や得点を変更しません。設定を有効にしたビルドを公開した後、旧バージョンを開いている参加者は再読み込みが必要です。

## エミュレーターで検証する

```sh
firebase emulators:start --only auth,firestore --project demo-kanji-color
```

別のターミナルで `node scripts/check-firestore.mjs` を実行します。検証専用のエミュレーターDBを初期化し、同時投稿、再送、漢字とひらがなの加点、読み取り権限を確認します。画面も操作する場合は `npm run dev -- --mode emulator` を使います。

[Firestore Security Rules](https://firebase.google.com/docs/firestore/security/rules-conditions) · [Firestoreのトランザクション](https://firebase.google.com/docs/firestore/manage-data/transactions)
# moji-no-iro
