-- =====================================================================
--  UPDATE 01 — status unggahan (aman) + refresh per rentang waktu
--  Jalankan SEKALI di SQL Editor bila Anda sudah menjalankan schema.sql versi pertama.
--  (Proyek baru tidak perlu file ini: schema.sql terbaru sudah memuatnya.)
-- =====================================================================

-- file yang sudah ada sebelumnya dianggap selesai; file baru mulai dari 'uploading'
alter table public.source_files add column if not exists status text not null default 'done';
alter table public.source_files alter column status set default 'uploading';
do $$ begin
  alter table public.source_files add constraint source_files_status_check check (status in ('uploading', 'done'));
exception when duplicate_object then null; end $$;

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

