-- コイントス・ローグライク: オンラインランキング用の設定
-- Supabase の SQL Editor に貼り付けて「Run」してください。何度実行しても同じ状態になります。
--
-- しくみ:
--   * 誰でもランキングを「見る」ことはできる (非表示にした記録を除く)
--   * スコアの「登録」は Edge Function (submit-score) だけが行う。
--     公開キーではデータベースに直接書き込めない
--   * 整理券 (1プレイごとの署名つきトークン) は1回しか使えないよう used_runs に記録する

-- スコア
create table if not exists public.scores (
  id         bigint generated always as identity primary key,
  mode       smallint    not null check (mode in (1, 2)),                       -- 1: スコアアタック / 2: サドンデス
  name       text        not null check (char_length(name) between 1 and 12),  -- プレイヤー名 (1〜12文字)
  score      integer     not null check (score between 1 and 100000000),       -- Mode1: 最終スコア / Mode2: 連勝数
  streak     integer     not null check (streak between 0 and 100000),         -- 最大連勝数
  created_at timestamptz not null default now()
);
-- 管理用: true にするとランキングに表示されなくなる (消さずに隠す)
alter table public.scores add column if not exists hidden boolean not null default false;

create index if not exists scores_mode_score_idx on public.scores (mode, score desc, created_at);

alter table public.scores enable row level security;

-- 見る: 誰でも (非表示を除く)
drop policy if exists "scores are readable by everyone" on public.scores;
drop policy if exists "visible scores are readable by everyone" on public.scores;
create policy "visible scores are readable by everyone"
  on public.scores for select
  to anon, authenticated
  using (not hidden);

-- 書く: 公開キーでは不可 (Edge Function が service_role で書き込む)
drop policy if exists "anyone can add a score" on public.scores;
revoke insert, update, delete on public.scores from anon, authenticated;
grant select on public.scores to anon, authenticated;

-- 使用済みの整理券 (Edge Function だけが読み書きする)
create table if not exists public.used_runs (
  rid     text primary key,
  used_at timestamptz not null default now()
);
alter table public.used_runs enable row level security;
revoke all on public.used_runs from anon, authenticated;

-- Edge Function (service_role) だけが書き込めるようにする
grant select, insert on public.scores to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select, insert on public.used_runs to service_role;

-- 不正な記録を隠すとき:  update public.scores set hidden = true where id = <番号>;
-- 消すとき:              delete from public.scores where id = <番号>;
