-- =====================================================================
--  UPDATE 02 — viewer publik (tanpa login) + ringkasan sensor untuk beranda/peta
--  Jalankan SEKALI di SQL Editor (aman diulang). Syarat: schema.sql & update_01 sudah dijalankan.
-- =====================================================================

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

