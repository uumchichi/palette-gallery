-- =====================================================================
-- 팔레트 프로젝트 계획서 전시관 — Supabase 데이터베이스 설정
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 [Run] 한 번.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------

-- 센터 (선택 상자 순서 = sort)
create table if not exists public.centers (
  id   serial primary key,
  name text unique not null,
  sort int not null
);

-- 운영 기간 (한 줄만 존재)
create table if not exists public.settings (
  id        int primary key default 1 check (id = 1),
  open_from date not null,
  open_to   date not null
);

-- 프로젝트 = 팀 하나. 관리자가 업로드 코드와 함께 미리 만들어 두고,
-- 팀이 코드를 넣어 내용(팀명·팀원·유형·이미지)을 채운다.
create table if not exists public.projects (
  id            uuid primary key default gen_random_uuid(),
  code          text unique not null,
  center_id     int not null references public.centers(id),
  team_name     text check (char_length(team_name) between 1 and 20),
  members       text[] not null default '{}',
  type          text check (type in ('video','music','item','board','digital')),
  images        text[] not null default '{}',
  submitted_at  timestamptz,
  updated_at    timestamptz,
  hidden        boolean not null default false,
  cheer_count   int not null default 0,
  comment_count int not null default 0
);

create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  center_id   int references public.centers(id),
  author_name text not null check (char_length(author_name) between 1 and 20),
  body        text not null check (char_length(body) between 1 and 500),
  pin_hash    text,
  is_bot      boolean not null default false,
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz
);
create index if not exists comments_project_idx on public.comments(project_id, created_at);

-- 공감: 브라우저마다 한 번 (client_id 는 브라우저에 저장된 무작위 값)
create table if not exists public.cheers (
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id  text not null,
  created_at timestamptz not null default now(),
  primary key (project_id, client_id)
);

-- 관리자 (Supabase Auth 사용자 id)
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- ---------------------------------------------------------------------
-- 2. 기본 데이터
-- ---------------------------------------------------------------------
insert into public.centers (name, sort) values
  ('성남청소년지역아동센터', 1), ('선너머지역아동센터', 2), ('파란바다지역아동센터', 3),
  ('도촌지역아동센터', 4), ('전주동산지역아동센터', 5), ('희망스쿨지역아동센터', 6),
  ('대광지역아동센터', 7), ('기쁨지역아동센터', 8), ('푸른지역아동센터', 9),
  ('문정1동지역아동센터', 10), ('민들레꽃피우기지역아동센터', 11), ('함께여는청소년학교', 12)
on conflict (name) do nothing;

insert into public.settings (id, open_from, open_to)
values (1, '2026-12-01', '2027-01-15')
on conflict (id) do nothing;

-- 6자리 업로드 코드 (헷갈리는 0/O, 1/I/L 제외)
create or replace function public.gen_code() returns text
language plpgsql as $$
declare
  chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.projects where code = c);
  end loop;
  return c;
end $$;

-- 센터마다 2팀 = 24개 코드 (프로젝트가 하나도 없을 때만)
do $$
begin
  if not exists (select 1 from public.projects) then
    insert into public.projects (code, center_id)
    select public.gen_code(), c.id from public.centers c, generate_series(1, 2) order by c.sort;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. 보안: 누구나 '읽기'만, 쓰기는 아래 함수로만
-- ---------------------------------------------------------------------
alter table public.centers  enable row level security;
alter table public.settings enable row level security;
alter table public.projects enable row level security;
alter table public.comments enable row level security;
alter table public.cheers   enable row level security;
alter table public.admins   enable row level security;

drop policy if exists "centers readable" on public.centers;
create policy "centers readable" on public.centers for select using (true);

drop policy if exists "settings readable" on public.settings;
create policy "settings readable" on public.settings for select using (true);

drop policy if exists "projects readable" on public.projects;
create policy "projects readable" on public.projects
  for select using (submitted_at is not null and not hidden);

drop policy if exists "comments readable" on public.comments;
create policy "comments readable" on public.comments for select using (not hidden);

-- 업로드 코드와 비밀번호 해시는 밖에서 절대 읽을 수 없게 열 단위로 막는다
revoke all on public.projects, public.comments, public.cheers, public.admins from anon, authenticated;
grant select (id, center_id, team_name, members, type, images, submitted_at, updated_at, cheer_count, comment_count)
  on public.projects to anon, authenticated;
grant select (id, project_id, center_id, author_name, body, is_bot, created_at, updated_at)
  on public.comments to anon, authenticated;
grant select on public.centers, public.settings to anon, authenticated;

-- 댓글 수 자동 계산
create or replace function public.sync_comment_count() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare pid uuid := coalesce(new.project_id, old.project_id);
begin
  update projects set comment_count =
    (select count(*) from comments where project_id = pid and not hidden)
  where id = pid;
  return null;
end $$;
drop trigger if exists comments_count on public.comments;
create trigger comments_count after insert or update or delete on public.comments
  for each row execute function public.sync_comment_count();

-- ---------------------------------------------------------------------
-- 4. 함수 (화면에서 부르는 것들)
-- ---------------------------------------------------------------------

-- 오늘(한국 시각)이 운영 기간인지
create or replace function public.is_open() returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select (now() at time zone 'Asia/Seoul')::date between open_from and open_to from settings where id = 1
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from admins where user_id = auth.uid())
$$;

-- 업로드 1단계: 코드 확인 → 센터명과 (이미 올렸다면) 기존 내용
create or replace function public.get_upload(p_code text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare r record;
begin
  select p.*, c.name as center_name into r
  from projects p join centers c on c.id = p.center_id
  where p.code = upper(trim(p_code));
  if not found then
    raise exception '코드를 찾을 수 없어요. 6자리를 다시 확인해 볼까요?';
  end if;
  return json_build_object(
    'id', r.id, 'center_name', r.center_name, 'team_name', r.team_name,
    'members', r.members, 'type', r.type, 'images', r.images,
    'submitted', r.submitted_at is not null
  );
end $$;

-- 업로드 2단계: 저장 (처음 올리기·수정 모두)
create or replace function public.save_project(
  p_code text, p_team text, p_members text[], p_type text, p_images text[]
) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare r record; first_time boolean;
begin
  if not is_open() then raise exception '지금은 운영 기간이 아니에요.'; end if;
  select * into r from projects where code = upper(trim(p_code)) for update;
  if not found then raise exception '코드를 찾을 수 없어요.'; end if;
  if coalesce(trim(p_team), '') = '' then raise exception '팀명을 넣어 주세요.'; end if;
  if p_type is null then raise exception '창작 유형을 골라 주세요.'; end if;
  if coalesce(array_length(p_images, 1), 0) not between 1 and 2 then
    raise exception '계획서 이미지를 1~2장 올려 주세요.';
  end if;
  first_time := r.submitted_at is null;
  update projects set
    team_name = trim(p_team),
    members = (select coalesce(array_agg(trim(m)), '{}') from unnest(p_members) m where trim(m) <> ''),
    type = p_type, images = p_images,
    submitted_at = coalesce(submitted_at, now()),
    updated_at = case when first_time then null else now() end
  where id = r.id;
  return json_build_object('id', r.id, 'first_time', first_time);
end $$;

-- 댓글 쓰기 / 고치기 / 지우기 (비밀번호 4자리)
create or replace function public.add_comment(
  p_project uuid, p_center int, p_name text, p_pin text, p_body text
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare new_id uuid;
begin
  if not is_open() then raise exception '지금은 운영 기간이 아니에요.'; end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception '비밀번호는 숫자 4자리예요.'; end if;
  if not exists (select 1 from projects where id = p_project and submitted_at is not null and not hidden) then
    raise exception '계획서를 찾을 수 없어요.';
  end if;
  insert into comments (project_id, center_id, author_name, body, pin_hash)
  values (p_project, p_center, trim(p_name), trim(p_body), crypt(p_pin, gen_salt('bf')))
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.edit_comment(p_id uuid, p_pin text, p_body text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  update comments set body = trim(p_body), updated_at = now()
  where id = p_id and not is_bot and pin_hash = crypt(p_pin, pin_hash);
  if not found then raise exception '비밀번호 4자리가 맞지 않아요. 다시 넣어 볼까요?'; end if;
end $$;

create or replace function public.delete_comment(p_id uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from comments where id = p_id and not is_bot and pin_hash = crypt(p_pin, pin_hash);
  if not found then raise exception '비밀번호 4자리가 맞지 않아요. 다시 넣어 볼까요?'; end if;
end $$;

-- 공감 누르기 / 취소
create or replace function public.toggle_cheer(p_project uuid, p_client text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare on_now boolean; n int;
begin
  if not is_open() then raise exception '지금은 운영 기간이 아니에요.'; end if;
  if length(p_client) < 10 then raise exception 'bad client'; end if;
  delete from cheers where project_id = p_project and client_id = p_client;
  if found then on_now := false;
  else
    insert into cheers (project_id, client_id) values (p_project, p_client);
    on_now := true;
  end if;
  update projects set cheer_count = (select count(*) from cheers where project_id = p_project)
  where id = p_project returning cheer_count into n;
  return json_build_object('cheered', on_now, 'count', n);
end $$;

create or replace function public.my_cheers(p_client text) returns setof uuid
language sql stable security definer set search_path = public, extensions as $$
  select project_id from cheers where client_id = p_client
$$;

-- ---------------------------------------------------------------------
-- 5. 관리자 함수 (로그인한 관리자만)
-- ---------------------------------------------------------------------
create or replace function public.admin_projects() returns table (
  id uuid, code text, center_name text, team_name text, type text,
  submitted_at timestamptz, hidden boolean, cheer_count int, comment_count int
)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception '관리자만 볼 수 있어요.'; end if;
  return query
    select p.id, p.code, c.name, p.team_name, p.type, p.submitted_at, p.hidden, p.cheer_count, p.comment_count
    from projects p join centers c on c.id = p.center_id order by c.sort, p.code;
end $$;

create or replace function public.admin_comments() returns table (
  id uuid, team_name text, author text, body text, is_bot boolean, hidden boolean, created_at timestamptz
)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception '관리자만 볼 수 있어요.'; end if;
  return query
    select m.id, p.team_name,
           case when m.is_bot then 'AI 응원봇' else coalesce(c.name || ' · ', '') || m.author_name end,
           m.body, m.is_bot, m.hidden, m.created_at
    from comments m join projects p on p.id = m.project_id left join centers c on c.id = m.center_id
    order by m.created_at desc;
end $$;

create or replace function public.admin_set_hidden(p_kind text, p_id uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception '관리자만 할 수 있어요.'; end if;
  if p_kind = 'project' then update projects set hidden = p_hidden where id = p_id;
  elsif p_kind = 'comment' then update comments set hidden = p_hidden where id = p_id;
  end if;
end $$;

create or replace function public.admin_add_code(p_center int) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin
  if not is_admin() then raise exception '관리자만 할 수 있어요.'; end if;
  c := gen_code();
  insert into projects (code, center_id) values (c, p_center);
  return c;
end $$;

create or replace function public.admin_set_period(p_from date, p_to date) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception '관리자만 할 수 있어요.'; end if;
  if p_to < p_from then raise exception '끝나는 날이 시작하는 날보다 빨라요.'; end if;
  update settings set open_from = p_from, open_to = p_to where id = 1;
end $$;

-- 함수 실행 권한
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_open(), public.get_upload(text),
  public.save_project(text, text, text[], text, text[]),
  public.add_comment(uuid, int, text, text, text),
  public.edit_comment(uuid, text, text), public.delete_comment(uuid, text),
  public.toggle_cheer(uuid, text), public.my_cheers(text)
to anon, authenticated;
grant execute on function
  public.is_admin(), public.admin_projects(), public.admin_comments(),
  public.admin_set_hidden(text, uuid, boolean), public.admin_add_code(int),
  public.admin_set_period(date, date)
to authenticated;

-- ---------------------------------------------------------------------
-- 6. 이미지 저장소: 계획서 사진 (공개 읽기, 이미지 5MB까지 올리기만 허용)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plans', 'plans', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "plans upload" on storage.objects;
create policy "plans upload" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'plans');

-- 업로드 코드 24개 확인용:
-- select c.name, p.code from projects p join centers c on c.id = p.center_id order by c.sort, p.code;
