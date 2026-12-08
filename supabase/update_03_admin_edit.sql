-- =====================================================================
--  UPDATE 03 — hapus data sensor (khusus administrator)
--  Jalankan SEKALI di SQL Editor (aman diulang). Dipakai tombol "Edit" di tabel sensor.
--
--  Penghapusan dilakukan BERTAHAP (per potongan baris) karena menghapus ratusan ribu
--  baris data per-menit dalam satu perintah bisa kena statement timeout (error 57014).
--  Dashboard memanggil fungsi ini berulang sampai selesai.
-- =====================================================================
create or replace function public.admin_purge_sensor(
  p_sensor      bigint,
  p_year        integer default null,      -- null = semua tahun
  p_drop_sensor boolean default false,     -- true (dan p_year null) = hapus juga barisnya di tabel sensors
  p_limit       integer default 10000)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n    integer := 0;
  more boolean;
  t0   timestamp;
  t1   timestamp;
begin
  if not public.has_role(array['admin']::public.app_role[]) then
    raise exception 'Hanya administrator yang boleh menghapus data' using errcode = '42501';
  end if;
  p_limit := greatest(500, least(coalesce(p_limit, 10000), 50000));
  if p_year is not null then
    t0 := make_timestamp(p_year, 1, 1, 0, 0, 0);
    t1 := make_timestamp(p_year + 1, 1, 1, 0, 0, 0);
  end if;

  -- 1) hapus satu potongan data mentah
  with d as (
    delete from public.pyranometer_raw
    where id in (select r.id from public.pyranometer_raw r
                 where r.sensor_id = p_sensor
                   and (p_year is null or (r.recorded_at >= t0 and r.recorded_at < t1))
                 limit p_limit)
    returning 1)
  select count(*) into n from d;

  select exists (select 1 from public.pyranometer_raw r
                 where r.sensor_id = p_sensor
                   and (p_year is null or (r.recorded_at >= t0 and r.recorded_at < t1))) into more;

  -- 2) data mentah habis: bersihkan ringkasan per jam, file tanpa data, dan (opsional) sensornya
  if not more then
    delete from public.pyranometer_hourly h
     where h.sensor_id = p_sensor
       and (p_year is null or (h.hour_start >= t0 and h.hour_start < t1));
    delete from public.source_files f
     where f.sensor_id = p_sensor
       and not exists (select 1 from public.pyranometer_raw r where r.file_id = f.id);
    if p_drop_sensor and p_year is null then
      delete from public.sensors s where s.id = p_sensor;
    end if;
  end if;

  return jsonb_build_object('deleted', n, 'done', not more);
end $$;

revoke all on function public.admin_purge_sensor(bigint, integer, boolean, integer) from public, anon;
grant execute on function public.admin_purge_sensor(bigint, integer, boolean, integer) to authenticated;
