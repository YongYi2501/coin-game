-- コイントス・ローグライク: オンラインランキング用テーブル
-- Supabase の SQL Editor に貼り付けて「Run」してください。

create table if not exists public.scores (
  id         bigint generated always as identity primary key,
  mode       smallint    not null check (mode in (1, 2)),                       -- 1: スコアアタック / 2: サドンデス
  name       text        not null check (char_length(name) between 1 and 12),  -- プレイヤー名 (1〜12文字)
  score      integer     not null check (score between 1 and 100000000),       -- Mode1: 最終スコア / Mode2: 連勝数
  streak     integer     not null check (streak between 0 and 100000),         -- 最大連勝数
  created_at timestamptz not null default now()
);

create index if not exists scores_mode_score_idx on public.scores (mode, score desc, created_at);

-- 行レベルセキュリティ: 誰でも「見る」「追加する」はできるが、書き換え・削除はできない
alter table public.scores enable row level security;

drop policy if exists "scores are readable by everyone" on public.scores;
create policy "scores are readable by everyone"
  on public.scores for select
  to anon, authenticated
  using (true);

drop policy if exists "anyone can add a score" on public.scores;
create policy "anyone can add a score"
  on public.scores for insert
  to anon, authenticated
  with check (true);

grant select, insert on public.scores to anon, authenticated;

-- 不適切な記録を消すときは、Supabase の Table Editor から該当の行を削除してください。
