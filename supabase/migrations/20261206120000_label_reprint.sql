-- QR 라벨 "재출력 필요" 표시.
--
-- 관리번호 변경(차량 이동·위치/파트 변경)·라벨 훼손·소화기 교체로 라벨을 다시 뽑아 붙여야 할 때
-- 시스템에서 바로 확인하고(QR Code 관리 → "재출력 필요" 탭), 점검 중에도 현장에서 표시할 수 있게 한다.
--
-- 소화기당 표시 1개(마지막 사유)만 둔다. 이력이 필요한 감사 대상이 아니라 "지금 할 일 목록"이기 때문.
--   label_reprint_reason : code_changed(관리번호 변경) / damaged(라벨 훼손) / replaced(소화기 교체) / other
--   label_reprint_flagged_at : 표시된 시각
--   label_reprint_note : 메모(선택)
--
-- 표시 시점
--   · 관리번호(asset_code)가 바뀌면 트리거가 자동으로 code_changed 표시(사람이 깜빡할 수 없게)
--   · 점검자가 점검 화면에서 "라벨 훼손/재출력 필요"를 체크하면 damaged 표시
--   · 관리자가 QR Code 관리에서 선택한 소화기를 수동 표시(교체·기타)
-- 해제 시점
--   · code_changed: 점검자가 "현재 관리번호"를 스캔하면 자동 해제 — 옛 라벨에는 옛 번호가 찍혀 있으므로
--     새 번호가 스캔됐다는 건 새 라벨이 붙었다는 증거다(옛 번호 스캔은 asset_code_history로 연결될 뿐 해제 안 함).
--   · 그 외 사유(관리번호가 그대로라 새/옛 라벨을 구별할 수 없음): 점검자가 점검 화면에서
--     "새 라벨 부착 확인"을 체크하거나, 관리자가 목록에서 "교체 완료" 처리

alter table public.extinguishers
  add column label_reprint_reason text
    check (label_reprint_reason in ('code_changed', 'damaged', 'replaced', 'other')),
  add column label_reprint_flagged_at timestamptz,
  add column label_reprint_note text;

comment on column public.extinguishers.label_reprint_reason is 'QR 라벨 재출력 필요 사유(없으면 null)';
comment on column public.extinguishers.label_reprint_flagged_at is '재출력 필요로 표시된 시각';
comment on column public.extinguishers.label_reprint_note is '재출력 필요 메모(선택)';

-- 1) 관리번호가 바뀌면 자동으로 재출력 필요 표시.
--    이름을 trg_z_… 로 지어 fn_set_extinguisher_asset_code(trg_set_…)가 asset_code를 재조합한 "뒤에" 실행되게 한다
--    (같은 시점의 BEFORE 트리거는 이름 순으로 실행됨).
create or replace function public.fn_flag_label_reprint_on_code_change()
returns trigger
language plpgsql
as $$
begin
  if new.asset_code is distinct from old.asset_code then
    new.label_reprint_reason := 'code_changed';
    new.label_reprint_flagged_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_z_flag_label_reprint on public.extinguishers;
create trigger trg_z_flag_label_reprint
  before update on public.extinguishers
  for each row execute function public.fn_flag_label_reprint_on_code_change();

-- 2) 점검 저장 시 라벨 표시를 반영하는 헬퍼.
--    점검자는 extinguishers를 수정할 수 없으므로(RLS) security definer로 이 표시 컬럼만 바꾼다.
--    다른 파트 소화기는 못 건드리도록 has_part_access로 한 번 더 확인한다.
--    p_action: 'report'(라벨 훼손/재출력 필요 표시) / 'confirm'(새 라벨 부착 확인) / null(스캔만)
create or replace function public.fn_apply_label_reprint(
  p_extinguisher_id uuid,
  p_scanned_code text,
  p_action text
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_part uuid;
  v_code text;
  v_reason text;
begin
  select part_id, asset_code, label_reprint_reason
    into v_part, v_code, v_reason
  from public.extinguishers where id = p_extinguisher_id;

  if v_part is null or not public.has_part_access(v_part) then
    return;
  end if;

  if p_action = 'report' then
    -- 이미 다른 사유로 표시돼 있으면 그대로 둔다(할 일은 어차피 재출력 하나)
    if v_reason is null then
      update public.extinguishers
      set label_reprint_reason = 'damaged', label_reprint_flagged_at = now()
      where id = p_extinguisher_id;
    end if;
  elsif p_action = 'confirm' then
    if v_reason is not null then
      update public.extinguishers
      set label_reprint_reason = null, label_reprint_flagged_at = null, label_reprint_note = null
      where id = p_extinguisher_id;
    end if;
  elsif v_reason = 'code_changed' and p_scanned_code is not null and p_scanned_code = v_code then
    update public.extinguishers
    set label_reprint_reason = null, label_reprint_flagged_at = null, label_reprint_note = null
    where id = p_extinguisher_id;
  end if;
end;
$$;

-- 3) 점검 저장 함수: payload의 label_action·scanned_code를 헬퍼에 전달(없으면 아무 일도 안 함 → 구버전 호환).
create or replace function public.fn_submit_inspection(p_payload jsonb)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_inspection_id uuid;
  v_photo_path text;
begin
  insert into public.inspections (
    extinguisher_id, inspector_id,
    pressure_ok, seal_ok, appearance_ok, installation_ok,
    agent_discharge_ok, agent_caking_ok, gauge_ok, handle_ok, hose_ok, hose_holder_ok,
    etc_ok, overall_result, memo, inspected_at, synced_at
  )
  values (
    (p_payload ->> 'extinguisher_id')::uuid,
    auth.uid(),
    (p_payload ->> 'pressure_ok')::boolean,
    (p_payload ->> 'seal_ok')::boolean,
    (p_payload ->> 'appearance_ok')::boolean,
    (p_payload ->> 'installation_ok')::boolean,
    (p_payload ->> 'agent_discharge_ok')::boolean,
    (p_payload ->> 'agent_caking_ok')::boolean,
    (p_payload ->> 'gauge_ok')::boolean,
    (p_payload ->> 'handle_ok')::boolean,
    (p_payload ->> 'hose_ok')::boolean,
    (p_payload ->> 'hose_holder_ok')::boolean,
    coalesce((p_payload ->> 'etc_ok')::boolean, true),
    p_payload ->> 'overall_result',
    p_payload ->> 'memo',
    (p_payload ->> 'inspected_at')::timestamptz,
    now()
  )
  returning id into v_inspection_id;

  for v_photo_path in
    select jsonb_array_elements_text(coalesce(p_payload -> 'photo_paths', '[]'::jsonb))
  loop
    insert into public.inspection_photos (inspection_id, storage_path)
    values (v_inspection_id, v_photo_path);
  end loop;

  perform public.fn_apply_label_reprint(
    (p_payload ->> 'extinguisher_id')::uuid,
    p_payload ->> 'scanned_code',
    p_payload ->> 'label_action'
  );

  return v_inspection_id;
end;
$$;
