alter table public.assets
  add column if not exists category text not null default 'OTHER' check (category in ('LAUNCHED','PRE_LAUNCH','STABLECOIN','OTHER')),
  add column if not exists description text;

create index if not exists assets_category_idx on public.assets(category) where archived_at is null;
