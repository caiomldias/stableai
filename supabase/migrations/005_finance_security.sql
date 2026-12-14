begin;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'finance_state', 'institution_connections', 'accounts', 'transactions',
    'transaction_overrides', 'investments', 'recurring_payments', 'boletos',
    'shared_expenses', 'vaults', 'vault_contributions', 'purchase_goals',
    'wishlist_items', 'notification_preferences', 'audit_events', 'push_subscriptions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner access" on public.%I', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
drop policy if exists push_subscriptions_owner on public.push_subscriptions;

create or replace function public.stableai_session_active(p_user_id uuid, p_session_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = p_session_id and s.user_id = p_user_id and s.aal = 'aal2'
      and (s.not_after is null or s.not_after > now())
  );
$$;
revoke all on function public.stableai_session_active(uuid, uuid) from public, anon, authenticated;
grant execute on function public.stableai_session_active(uuid, uuid) to service_role;

alter table public.finance_state add column if not exists revision uuid not null default gen_random_uuid();
-- Existing snapshots remain readable until the first verified login.
-- Refuse unencrypted writes from an obsolete Worker during a rollout.
alter table public.finance_state drop constraint if exists finance_state_encrypted;
alter table public.finance_state add constraint finance_state_encrypted check (
  payload = '{}'::jsonb or (
    payload ? 'sealed' and jsonb_typeof(payload->'sealed') = 'string'
    and payload->>'sealed' like 'enc:v1:%' and (payload - 'sealed') = '{}'::jsonb
  )
) not valid;
alter table public.institution_connections
  add column if not exists account_ids text[],
  add column if not exists investment_ids text[];
update public.institution_connections c set
  account_ids = array(select a.pluggy_account_id from public.accounts a where a.connection_id=c.id and a.user_id=c.user_id),
  investment_ids = array(select i.pluggy_investment_id from public.investments i where i.connection_id=c.id and i.user_id=c.user_id)
where account_ids is null or investment_ids is null;

-- Serialize writes per user. A stale sync cannot restore a removed connection.
create or replace function public.stableai_commit_connection(
  p_user_id uuid, p_revision uuid, p_payload jsonb, p_connection_id uuid,
  p_item_id uuid, p_action text, p_accounts text[], p_investments text[]
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if jsonb_typeof(p_payload->'sealed') is distinct from 'string' then
    raise exception 'Invalid snapshot';
  end if;
  update public.finance_state set payload=p_payload, revision=gen_random_uuid(), updated_at=now()
    where user_id=p_user_id and revision=p_revision;
  if not found then raise exception 'Snapshot changed'; end if;

  if p_action='pluggy.register' then
    insert into public.institution_connections(id,user_id,pluggy_item_id,status,account_ids,investment_ids)
      values (p_connection_id,p_user_id,p_item_id::text,'SYNCING','{}','{}');
  elsif p_action='pluggy.sync' then
    update public.institution_connections set
      status='CONNECTED', last_sync_at=now(), account_ids=p_accounts, investment_ids=p_investments
      where id=p_connection_id and user_id=p_user_id and pluggy_item_id=p_item_id::text;
    if not found then raise exception 'Connection changed'; end if;
  elsif p_action in ('pluggy.disconnect_keep_history','pluggy.disconnect_and_delete') then
    if p_action='pluggy.disconnect_keep_history' then
      update public.accounts set connection_id=null where user_id=p_user_id and connection_id=p_connection_id;
      update public.investments set connection_id=null where user_id=p_user_id and connection_id=p_connection_id;
    end if;
    delete from public.institution_connections
      where id=p_connection_id and user_id=p_user_id and pluggy_item_id=p_item_id::text;
    if not found then raise exception 'Connection changed'; end if;
  else
    raise exception 'Invalid action';
  end if;
  insert into public.audit_events(user_id, action, target_type, target_id)
    values (p_user_id,p_action,'institution_connection',p_connection_id::text);
end $$;
revoke all on function public.stableai_commit_connection(uuid,uuid,jsonb,uuid,uuid,text,text[],text[]) from public, anon, authenticated;
grant execute on function public.stableai_commit_connection(uuid,uuid,jsonb,uuid,uuid,text,text[],text[]) to service_role;

commit;
