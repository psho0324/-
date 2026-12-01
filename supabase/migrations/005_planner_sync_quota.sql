-- 005: 플래너 계정 동기화의 계정별 용량 제한과 처리 기록(receipts) 축소.
-- 004_planner_sync.sql 다음에 실행합니다. 다시 실행해도 자료·사용량·한도를 바꾸지 않습니다.
-- 운영 적용 순서와 확인 방법: desktop/docs/account-sync-setup.md의 "005 용량 제한 적용".
-- 005를 적용한 뒤에는 004를 다시 실행하지 않습니다(004의 옛 함수로 되돌아갑니다). 실수로 실행했다면 005를 다시 실행합니다.
begin;

-- 한도는 운영자만 바꿀 수 있는 한 줄짜리 설정입니다. 앱 사용자는 읽거나 바꿀 수 없습니다.
create table if not exists public.planner_sync_limits (
  id boolean primary key default true check (id),
  max_items integer not null default 20000 check (max_items between 1 and 10000000),        -- 살아 있는 항목 수
  max_bytes bigint not null default 20971520 check (max_bytes between 1 and 10737418240),   -- 살아 있는 항목 자료의 전체 크기(20MB)
  max_rows integer not null default 100000 check (max_rows between 1 and 100000000),        -- 삭제 표시를 포함한 전체 행 수
  receipt_days integer not null default 90 check (receipt_days between 1 and 3650)          -- 처리 기록 보관 기간
);
insert into public.planner_sync_limits(id) values (true) on conflict (id) do nothing;
alter table public.planner_sync_limits enable row level security;
revoke all on public.planner_sync_limits from public,anon,authenticated;

-- 계정별 사용량은 동기화 때마다 같이 갱신하고, 이 마이그레이션에서 저장된 항목으로 다시 셉니다.
alter table public.planner_sync_heads add column if not exists item_count bigint not null default 0;
alter table public.planner_sync_heads add column if not exists data_bytes bigint not null default 0;
alter table public.planner_sync_heads add column if not exists row_count bigint not null default 0;
insert into public.planner_sync_heads(user_id,revision,item_count,data_bytes,row_count)
select user_id,coalesce(max(revision),0),
  count(*) filter (where data is not null),
  coalesce(sum(octet_length(data::text)) filter (where data is not null),0),
  count(*)
from public.planner_sync_items group by user_id
on conflict (user_id) do update set item_count=excluded.item_count,data_bytes=excluded.data_bytes,row_count=excluded.row_count;
update public.planner_sync_heads h set item_count=0,data_bytes=0,row_count=0
where not exists (select 1 from public.planner_sync_items i where i.user_id=h.user_id);

-- 처리 기록에는 요청 전체 대신 지문(fingerprint)의 SHA-256만 남깁니다. 같은 작업 ID의 재전송을
-- 이 해시로 확인하므로 재전송 안전(같은 요청 → 같은 확인 응답)은 그대로입니다.
alter table public.planner_sync_receipts add column if not exists fingerprint_hash text;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema='public' and table_name='planner_sync_receipts' and column_name='fingerprint') then
    execute $q$update public.planner_sync_receipts
      set fingerprint_hash=encode(sha256(convert_to(fingerprint::text,'UTF8')),'hex') where fingerprint_hash is null$q$;
    alter table public.planner_sync_receipts drop column fingerprint;
  end if;
end $$;
alter table public.planner_sync_receipts alter column fingerprint_hash set not null;
alter table public.planner_sync_receipts drop constraint if exists planner_sync_receipts_hash_format;
alter table public.planner_sync_receipts add constraint planner_sync_receipts_hash_format check (fingerprint_hash ~ '^[0-9a-f]{64}$');
create index if not exists planner_sync_receipts_age on public.planner_sync_receipts(user_id,created_at);

create or replace function public.planner_sync(p_device_id uuid,p_cursor bigint,p_ops jsonb,p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid(); h public.planner_sync_heads; lim public.planner_sync_limits;
  op jsonb; v_op_id uuid; base_revision bigint;
  item public.planner_sync_items; item_found boolean; receipt public.planner_sync_receipts;
  payload jsonb; v_hash text; ack jsonb; acks jsonb := '[]'::jsonb;
  conflict_id uuid; seen uuid[] := '{}'::uuid[]; changes jsonb; next_cursor bigint; more boolean; conflict_count bigint;
  d_items bigint; d_bytes bigint; d_rows bigint;
begin
  if actor is null then raise insufficient_privilege using message='planner_login_required'; end if;
  if p_device_id is null or p_cursor is null or p_cursor<0 or p_cursor>9007199254740991
     or p_limit is null or p_limit not between 1 and 500 or p_ops is null
     or jsonb_typeof(p_ops)<>'array' or jsonb_array_length(p_ops)>100 or octet_length(p_ops::text)>20000000 then
    raise invalid_parameter_value using message='planner_invalid_request';
  end if;
  select * into lim from public.planner_sync_limits where id;
  if not found then
    insert into public.planner_sync_limits(id) values (true) on conflict (id) do nothing;
    select * into lim from public.planner_sync_limits where id;
  end if;
  insert into public.planner_sync_heads(user_id) values(actor) on conflict(user_id) do nothing;
  select * into h from public.planner_sync_heads where user_id=actor for update;
  if p_cursor>h.revision then raise invalid_parameter_value using message='planner_cursor_ahead'; end if;
  -- 오래된 처리 기록 정리(이 계정 것만). 보관 기간보다 오래 멈춰 있던 재전송은 새 변경으로 처리되고, 다른 기기와 겹치면 충돌 기록으로 남습니다.
  delete from public.planner_sync_receipts where user_id=actor and created_at<now()-make_interval(days=>lim.receipt_days);
  for op in select value from jsonb_array_elements(p_ops) loop
    if jsonb_typeof(op)<>'object' or jsonb_typeof(op->'opId') is distinct from 'string'
       or jsonb_typeof(op->'kind') is distinct from 'string' or jsonb_typeof(op->'id') is distinct from 'string'
       or (op->>'opId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or jsonb_typeof(op->'baseRevision') is distinct from 'number' or (op->>'baseRevision') !~ '^[0-9]{1,16}$'
       or not (op ? 'data') then raise invalid_parameter_value using message='planner_invalid_operation'; end if;
    v_op_id := (op->>'opId')::uuid; base_revision := (op->>'baseRevision')::bigint;
    if base_revision>9007199254740991 or v_op_id=any(seen) then raise invalid_parameter_value using message='planner_invalid_operation'; end if;
    seen := array_append(seen,v_op_id);
    payload := nullif(op->'data','null'::jsonb);
    perform public.planner_sync_validate_item(op->>'kind',op->>'id',payload);
    v_hash := encode(sha256(convert_to(jsonb_build_object('deviceId',p_device_id,'kind',op->>'kind','id',op->>'id',
      'baseRevision',base_revision,'data',payload)::text,'UTF8')),'hex');
    select * into receipt from public.planner_sync_receipts where user_id=actor and planner_sync_receipts.op_id=v_op_id;
    if found then
      if receipt.fingerprint_hash is distinct from v_hash then raise invalid_parameter_value using message='planner_operation_reused'; end if;
      acks := acks || jsonb_build_array(receipt.result);
      continue;
    end if;
    select * into item from public.planner_sync_items where user_id=actor and kind=op->>'kind' and id=op->>'id';
    item_found := found;
    if not item_found then item.revision := 0; item.data := null; end if;
    d_items := (payload is not null)::int - (item.data is not null)::int;
    d_bytes := coalesce(octet_length(payload::text),0) - coalesce(octet_length(item.data::text),0);
    d_rows := case when item_found then 0 else 1 end;
    -- 한도를 넘기게 만드는 변경만 그 항목 단위로 거절합니다. 요청 전체를 실패시키지 않아 나머지 변경과 받기는 계속됩니다.
    -- 거절은 처리 기록을 남기지 않으므로, 공간이 생긴 뒤 같은 작업을 다시 보내면 한 번만 적용됩니다.
    if (d_items>0 and h.item_count+d_items>lim.max_items)
       or (d_bytes>0 and h.data_bytes+d_bytes>lim.max_bytes)
       or (d_rows>0 and h.row_count+d_rows>lim.max_rows) then
      acks := acks || jsonb_build_array(jsonb_build_object('opId',v_op_id,'kind',op->>'kind','id',op->>'id',
        'revision',null,'conflictId',null,'rejected','quota'));
      continue;
    end if;
    conflict_id := null;
    if base_revision is distinct from item.revision and payload is distinct from item.data then
      insert into public.planner_sync_conflicts(user_id,device_id,kind,id,base_revision,current_revision,current_data,incoming_data)
      values(actor,p_device_id,op->>'kind',op->>'id',base_revision,item.revision,item.data,payload)
      returning planner_sync_conflicts.conflict_id into conflict_id;
    end if;
    if h.revision=9007199254740991 then raise program_limit_exceeded using message='planner_revision_limit'; end if;
    h.revision := h.revision+1;
    insert into public.planner_sync_items(user_id,kind,id,revision,data)
    values(actor,op->>'kind',op->>'id',h.revision,payload)
    on conflict(user_id,kind,id) do update set revision=excluded.revision,data=excluded.data,updated_at=now();
    h.item_count := h.item_count+d_items; h.data_bytes := h.data_bytes+d_bytes; h.row_count := h.row_count+d_rows;
    ack := jsonb_build_object('opId',v_op_id,'kind',op->>'kind','id',op->>'id','revision',h.revision,'conflictId',conflict_id);
    insert into public.planner_sync_receipts(user_id,op_id,fingerprint_hash,result) values(actor,v_op_id,v_hash,ack);
    acks := acks || jsonb_build_array(ack);
  end loop;
  update public.planner_sync_heads set revision=h.revision,item_count=h.item_count,data_bytes=h.data_bytes,row_count=h.row_count
  where user_id=actor;
  with candidates as (
    select revision,jsonb_build_object('kind',kind,'id',id,'revision',revision,'data',data) as row
    from public.planner_sync_items where user_id=actor and revision>p_cursor order by revision limit p_limit
  ), bounded as (
    select revision,row,sum(octet_length(row::text)+2) over(order by revision) as bytes from candidates
  )
  select coalesce(jsonb_agg(row order by revision),'[]'::jsonb),coalesce(max(revision),p_cursor)
  into changes,next_cursor from bounded where bytes<=3145728;
  select exists(select 1 from public.planner_sync_items where user_id=actor and revision>next_cursor) into more;
  select least(count(*),9007199254740991) into conflict_count from public.planner_sync_conflicts where user_id=actor;
  return jsonb_build_object('acks',acks,'changes',changes,'cursor',next_cursor,'hasMore',more,'conflictCount',conflict_count,
    'usage',jsonb_build_object('items',h.item_count,'bytes',h.data_bytes,'rows',h.row_count,
      'maxItems',lim.max_items,'maxBytes',lim.max_bytes,'maxRows',lim.max_rows));
end $$;
revoke all on function public.planner_sync(uuid,bigint,jsonb,integer) from public,anon,authenticated;
grant execute on function public.planner_sync(uuid,bigint,jsonb,integer) to authenticated;

-- 운영자용: 모든 계정의 오래된 처리 기록을 정리합니다(SQL Editor 또는 예약 작업에서 실행). 앱 사용자는 실행할 수 없습니다.
create or replace function public.planner_sync_prune_receipts()
returns bigint language plpgsql security definer set search_path='' as $$
declare removed bigint; days integer;
begin
  select receipt_days into days from public.planner_sync_limits where id;
  delete from public.planner_sync_receipts where created_at<now()-make_interval(days=>coalesce(days,90));
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke all on function public.planner_sync_prune_receipts() from public,anon,authenticated;

commit;
