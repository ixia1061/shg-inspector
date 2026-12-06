-- 차량의 소속 건물을 바꿀 수 있게 한다(삭제 후 재등록하면 점검 이력까지 사라지므로).
--
-- 배경: 차량 소화기 관리번호는 `{파트}-{건물번호}-차-{번호}`이고 번호는 "파트별·건물 단위"로
--   채번된다. 그런데 차량의 building_id가 바뀌어도 소화기 행은 건드려지지 않아
--   (관리번호 재계산 트리거는 extinguishers 컬럼 변경에만 반응) 관리번호가 옛 건물 번호로 남는다.
--
-- 해결: vehicles.building_id가 바뀌면 그 차량의 소화기를 새 건물 기준으로 재번호한다.
--   · 번호는 새 건물에 이미 있는 같은 파트 차량 소화기의 "마지막 번호 뒤로 이어 붙인다"
--     (기존 번호와 겹치지 않게). 이동하는 소화기끼리는 기존 번호 순서를 유지.
--   · extinguisher_no를 명시적으로 갱신하면 기존 BEFORE 트리거(fn_set_extinguisher_asset_code)가
--     asset_code를 재조합하고, 이력 트리거가 옛 코드를 asset_code_history에 남겨
--     이미 붙은 옛 QR도 새 소화기로 연결된다. 점검 이력·사진·조치는 소화기 id 기준이라 그대로.
--   · 같은 사업장의 건물로만 이동 가능(관리파트가 사업장에 묶여 있음).
--   · security definer: 소화기 RLS는 파트 단위라 파트 일부만 맡은 관리자는 다른 파트 소화기를
--     못 고친다 → 그런 소화기가 섞인 차량은 이동을 거부해, 남의 파트 번호를 흔들지 못하게 한다.

create or replace function public.fn_renumber_vehicle_extinguishers()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_old_site uuid;
  v_new_site uuid;
  v_part uuid;
begin
  if new.building_id is not distinct from old.building_id then
    return new;
  end if;

  select site_id into v_old_site from public.buildings where id = old.building_id;
  select site_id into v_new_site from public.buildings where id = new.building_id;
  if v_old_site is distinct from v_new_site then
    raise exception '같은 사업장의 건물로만 차량을 이동할 수 있습니다';
  end if;

  -- 다른 파트(내 권한 밖) 소화기가 섞여 있으면 이동 거부
  if exists (
    select 1 from public.extinguishers e
    where e.vehicle_id = new.id and not public.has_part_access(e.part_id)
  ) then
    raise exception '권한이 없는 관리파트의 소화기가 있는 차량은 이동할 수 없습니다';
  end if;

  -- 새 건물·파트 단위 채번 경쟁 방지(소화기 등록 트리거와 같은 잠금 키)
  for v_part in
    select distinct e.part_id from public.extinguishers e
    where e.vehicle_id = new.id
    order by 1
  loop
    perform pg_advisory_xact_lock(hashtext('bvh:' || new.building_id::text || ':part:' || v_part::text));
  end loop;

  update public.extinguishers e
  set extinguisher_no = x.new_no
  from (
    select
      e2.id,
      coalesce(m.mx, 0)
        + row_number() over (partition by e2.part_id order by e2.extinguisher_no, e2.created_at, e2.id) as new_no
    from public.extinguishers e2
    left join (
      -- 새 건물에 이미 있는 같은 파트 차량 소화기의 마지막 번호(이동하는 차량 자신은 제외)
      select e3.part_id, max(e3.extinguisher_no) as mx
      from public.extinguishers e3
      join public.vehicles v3 on v3.id = e3.vehicle_id
      where v3.building_id = new.building_id
        and v3.id <> new.id
        and e3.location_type = 'VEHICLE'
      group by e3.part_id
    ) m on m.part_id = e2.part_id
    where e2.vehicle_id = new.id
  ) x
  where e.id = x.id;

  return new;
end;
$$;

drop trigger if exists trg_renumber_vehicle_extinguishers on public.vehicles;
create trigger trg_renumber_vehicle_extinguishers
  after update of building_id on public.vehicles
  for each row execute function public.fn_renumber_vehicle_extinguishers();
