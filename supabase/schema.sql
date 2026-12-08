-- =====================================================================
--  IESR Pyranometer — skema database Supabase (PostgreSQL)
--  Cara pakai: Supabase Dashboard > SQL Editor > New query > tempel > Run
--  Aman dijalankan ulang (memakai "if not exists" / "create or replace").
-- =====================================================================

-- 1) PERAN PENGGUNA ----------------------------------------------------
do $$ begin
  create type public.app_role as enum ('viewer', 'uploader', 'admin');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text not null default '',
  role        public.app_role not null default 'viewer',   -- akun baru = viewer
  created_at  timestamptz not null default now()
);

-- Profil dibuat otomatis setiap ada akun baru
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Pengecekan peran (dipakai oleh aturan akses di bawah)
create or replace function public.has_role(roles public.app_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = (select auth.uid()) and p.role = any (roles));
$$;

-- 2) DATA ---------------------------------------------------------------
create table if not exists public.sensors (
  id         bigint generated always as identity primary key,
  code       text not null unique,            -- mis. 'Kevin_Toba'
  name       text not null,
  location   text,
  latitude   double precision,
  longitude  double precision,
  created_at timestamptz not null default now()
);

-- Satu baris per file .xlsx yang diunggah (path sama = file ditimpa saat unggah ulang)
create table if not exists public.source_files (
  id          bigint generated always as identity primary key,
  sensor_id   bigint not null references public.sensors(id) on delete cascade,
  source_path text   not null,                -- mis. 'April/pyrano_part1.xlsx'
  file_name   text   not null,                -- = kolom Source.Name
  row_count   integer not null default 0,
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now(),
  status      text not null default 'uploading' check (status in ('uploading', 'done')),  -- 'done' = semua baris masuk
  unique (sensor_id, source_path)
);

-- Data mentah per menit
create table if not exists public.pyranometer_raw (
  id              bigint generated always as identity primary key,
  sensor_id       bigint not null references public.sensors(id) on delete cascade,
  file_id         bigint not null references public.source_files(id) on delete cascade,
  recorded_at     timestamp not null,         -- jam dinding sesuai data (tanpa zona waktu)
  irradiance_wm2  double precision not null   -- kolom Pyranometer(W/m2)
);
create index if not exists pyranometer_raw_sensor_time_idx on public.pyranometer_raw (sensor_id, recorded_at);
create index if not exists pyranometer_raw_file_idx        on public.pyranometer_raw (file_id);

-- Ringkasan per jam: tabel yang dibaca dashboard
create table if not exists public.pyranometer_hourly (
  sensor_id     bigint not null references public.sensors(id) on delete cascade,
  hour_start    timestamp not null,
  kwh_m2        double precision not null,    -- SUM( W/1000 * 1/60 )  = kWh/m2/days
  avg_wm2       double precision not null,    -- AVERAGE W/m2
  sample_count  integer not null,
  primary key (sensor_id, hour_start)
);

-- 3) FUNGSI -------------------------------------------------------------
-- Hitung ulang ringkasan per jam dari data mentah (hanya file berstatus 'done').
-- p_from / p_to (opsional) membatasi rentang waktu agar cepat untuk data besar.
drop function if exists public.refresh_hourly(bigint);
create or replace function public.refresh_hourly(p_sensor bigint, p_from timestamp default null, p_to timestamp default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.has_role(array['uploader', 'admin']::public.app_role[]) then
    raise exception 'Tidak punya izin' using errcode = '42501';
  end if;
  delete from public.pyranometer_hourly
   where sensor_id = p_sensor
     and (p_from is null or hour_start >= date_trunc('hour', p_from))
     and (p_to   is null or hour_start <= p_to);
  insert into public.pyranometer_hourly (sensor_id, hour_start, kwh_m2, avg_wm2, sample_count)
  select r.sensor_id, date_trunc('hour', r.recorded_at),
         sum(r.irradiance_wm2 / 1000.0 * (1.0 / 60.0)), avg(r.irradiance_wm2), count(*)
  from public.pyranometer_raw r
  join public.source_files f on f.id = r.file_id and f.status = 'done'
  where r.sensor_id = p_sensor
    and (p_from is null or r.recorded_at >= date_trunc('hour', p_from))
    and (p_to   is null or r.recorded_at <= p_to)
  group by 1, 2;
  get diagnostics n = row_count;
  return n;
end $$;

-- Menandai satu file selesai diunggah bila jumlah barisnya cocok (atomik)
create or replace function public.finish_file(p_file bigint)
returns integer language plpgsql security definer set search_path = public as $$
declare f public.source_files; n integer;
begin
  select * into f from public.source_files where id = p_file;
  if not found then raise exception 'File tidak ditemukan'; end if;
  if f.uploaded_by is distinct from (select auth.uid())
     or not public.has_role(array['uploader', 'admin']::public.app_role[]) then
    raise exception 'Tidak punya izin' using errcode = '42501';
  end if;
  select count(*) into n from public.pyranometer_raw where file_id = p_file;
  if n <> f.row_count then
    raise exception 'Jumlah baris tidak cocok: masuk % dari %', n, f.row_count;
  end if;
  update public.source_files set status = 'done' where id = p_file;
  return n;
end $$;

-- Data dashboard satu tahun dalam satu respons: [[bulan, hari, jam, kWh, W/m2, n], ...]
create or replace function public.get_dashboard_data(p_sensor bigint, p_year integer)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(
           extract(month from hour_start)::int, extract(day from hour_start)::int, extract(hour from hour_start)::int,
           round(kwh_m2::numeric, 7), round(avg_wm2::numeric, 4), sample_count) order by hour_start), '[]'::jsonb)
  from public.pyranometer_hourly
  where sensor_id = p_sensor
    and hour_start >= make_timestamp(p_year, 1, 1, 0, 0, 0)
    and hour_start <  make_timestamp(p_year + 1, 1, 1, 0, 0, 0);
$$;

-- Daftar tahun yang tersedia untuk satu sensor
create or replace function public.get_years(p_sensor bigint)
returns integer[] language sql stable set search_path = public as $$
  select coalesce(array_agg(y order by y), '{}')
  from (select distinct extract(year from hour_start)::int as y
        from public.pyranometer_hourly where sensor_id = p_sensor) t;
$$;

-- 4) KEAMANAN: RLS (baris) + GRANT (tabel) --------------------------------
alter table public.profiles           enable row level security;
alter table public.sensors            enable row level security;
alter table public.source_files       enable row level security;
alter table public.pyranometer_raw    enable row level security;
alter table public.pyranometer_hourly enable row level security;

-- profiles: lihat milik sendiri (admin: semua); hanya admin yang boleh mengubah peran
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.has_role(array['admin']::public.app_role[]));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (public.has_role(array['admin']::public.app_role[]))
  with check (public.has_role(array['admin']::public.app_role[]));

-- sensors: semua pengguna login boleh melihat; hanya admin mengelola
drop policy if exists sensors_select on public.sensors;
create policy sensors_select on public.sensors for select to authenticated using (true);
drop policy if exists sensors_write on public.sensors;
create policy sensors_write on public.sensors for all to authenticated
  using (public.has_role(array['admin']::public.app_role[]))
  with check (public.has_role(array['admin']::public.app_role[]));

-- source_files: lihat semua; uploader & admin menambah (status awal 'uploading', milik sendiri);
-- hapus: admin, atau pemilik untuk file yang belum selesai (supaya unggahan gagal bisa diulang)
drop policy if exists source_files_select on public.source_files;
create policy source_files_select on public.source_files for select to authenticated using (true);
drop policy if exists source_files_insert on public.source_files;
create policy source_files_insert on public.source_files for insert to authenticated
  with check (public.has_role(array['uploader', 'admin']::public.app_role[])
              and status = 'uploading' and uploaded_by = (select auth.uid()));
drop policy if exists source_files_delete on public.source_files;
create policy source_files_delete on public.source_files for delete to authenticated
  using (public.has_role(array['admin']::public.app_role[])
         or (public.has_role(array['uploader']::public.app_role[])
             and uploaded_by = (select auth.uid()) and status = 'uploading'));

-- pyranometer_raw: data mentah hanya untuk uploader & admin; baris hanya boleh ditambahkan
-- ke file milik sendiri yang masih 'uploading'; hapus hanya admin
drop policy if exists raw_select on public.pyranometer_raw;
create policy raw_select on public.pyranometer_raw for select to authenticated
  using (public.has_role(array['uploader', 'admin']::public.app_role[]));
drop policy if exists raw_insert on public.pyranometer_raw;
create policy raw_insert on public.pyranometer_raw for insert to authenticated
  with check (public.has_role(array['uploader', 'admin']::public.app_role[])
              and exists (select 1 from public.source_files f
                          where f.id = file_id and f.status = 'uploading' and f.uploaded_by = (select auth.uid())));
drop policy if exists raw_delete on public.pyranometer_raw;
create policy raw_delete on public.pyranometer_raw for delete to authenticated
  using (public.has_role(array['admin']::public.app_role[]));

-- pyranometer_hourly: semua pengguna login boleh membaca; penulisan hanya lewat refresh_hourly()
drop policy if exists hourly_select on public.pyranometer_hourly;
create policy hourly_select on public.pyranometer_hourly for select to authenticated using (true);

-- GRANT eksplisit (proyek Supabase baru tidak lagi membuka tabel ke API secara otomatis)
grant select, update                 on public.profiles           to authenticated;
grant select, insert, update, delete on public.sensors            to authenticated;
grant select, insert, delete         on public.source_files       to authenticated;
grant select, insert, delete         on public.pyranometer_raw    to authenticated;
grant select                         on public.pyranometer_hourly to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Fungsi: tutup untuk pengunjung tanpa login, buka untuk pengguna login
revoke all on function public.has_role(public.app_role[])      from public, anon;
revoke all on function public.refresh_hourly(bigint, timestamp, timestamp) from public, anon;
revoke all on function public.finish_file(bigint)              from public, anon;
revoke all on function public.get_dashboard_data(bigint, int)  from public, anon;
revoke all on function public.get_years(bigint)                from public, anon;
grant execute on function public.has_role(public.app_role[])     to authenticated;
grant execute on function public.refresh_hourly(bigint, timestamp, timestamp) to authenticated;
grant execute on function public.finish_file(bigint)             to authenticated;
grant execute on function public.get_dashboard_data(bigint, int) to authenticated;
grant execute on function public.get_years(bigint)               to authenticated;

-- ===== AKSES PUBLIK (viewer tanpa login): hanya sensor + ringkasan per jam =====
-- Data mentah, daftar file, dan profil pengguna TETAP tertutup untuk pengunjung.
grant select on public.sensors            to anon;
grant select on public.pyranometer_hourly to anon;

drop policy if exists sensors_select_anon on public.sensors;
create policy sensors_select_anon on public.sensors for select to anon using (true);
drop policy if exists hourly_select_anon on public.pyranometer_hourly;
create policy hourly_select_anon on public.pyranometer_hourly for select to anon using (true);

-- Rentang koordinat valid (boleh kosong = null)
do $$ begin
  alter table public.sensors add constraint sensors_lat_check check (latitude  is null or latitude  between -90 and 90);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.sensors add constraint sensors_lon_check check (longitude is null or longitude between -180 and 180);
exception when duplicate_object then null; end $$;

-- Ringkasan semua sensor untuk halaman beranda: lokasi + rentang tahun data
create or replace function public.get_sensor_overview()
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'code', s.code, 'name', s.name, 'location', s.location,
           'latitude', s.latitude, 'longitude', s.longitude,
           'first_year', h.y0, 'last_year', h.y1, 'hours', coalesce(h.n, 0)) order by s.name), '[]'::jsonb)
  from public.sensors s
  left join (select sensor_id, min(extract(year from hour_start))::int as y0,
                    max(extract(year from hour_start))::int as y1, count(*) as n
             from public.pyranometer_hourly group by sensor_id) h on h.sensor_id = s.id;
$$;

revoke all on function public.get_sensor_overview() from public;
revoke all on function public.get_dashboard_data(bigint, int) from public;
revoke all on function public.get_years(bigint) from public;
grant execute on function public.get_sensor_overview()        to anon, authenticated;
grant execute on function public.get_dashboard_data(bigint, int) to anon, authenticated;
grant execute on function public.get_years(bigint)            to anon, authenticated;

-- 5) DATA AWAL ------------------------------------------------------------
insert into public.sensors (code, name)
values ('Kevin_Toba', 'Toba')
on conflict (code) do nothing;
-- Isi koordinat bila sudah ada, contoh:
-- update public.sensors set latitude = -6.2088, longitude = 106.8456, location = 'Nama lokasi' where code = 'Kevin_Toba';

-- 6) ADMIN PERTAMA (jalankan SETELAH akun pertama dibuat di Authentication > Users)
-- update public.profiles set role = 'admin' where email = 'email-anda@contoh.com';
