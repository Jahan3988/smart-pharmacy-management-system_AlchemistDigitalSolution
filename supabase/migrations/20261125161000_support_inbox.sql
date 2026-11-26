begin;

create table public.support_conversations (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  created_by uuid not null references public.profiles (id) on delete restrict,
  subject text not null
    check (length(btrim(subject)) between 1 and 180),
  status text not null default 'open'
    check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id)
);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null,
  conversation_id uuid not null,
  sender_id uuid not null references public.profiles (id) on delete restrict,
  body text not null
    check (length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  foreign key (conversation_id, pharmacy_id)
    references public.support_conversations (id, pharmacy_id) on delete cascade
);

create index support_conversations_pharmacy_updated_idx
  on public.support_conversations (pharmacy_id, updated_at desc);
create index support_messages_conversation_created_idx
  on public.support_messages (conversation_id, created_at);

alter table public.support_conversations enable row level security;
alter table public.support_messages enable row level security;

revoke all on public.support_conversations, public.support_messages
  from public, anon, authenticated;
grant select on public.support_conversations, public.support_messages
  to authenticated;
grant update (status) on public.support_conversations to authenticated;
grant insert (pharmacy_id, conversation_id, sender_id, body)
  on public.support_messages to authenticated;

create policy support_conversations_read
on public.support_conversations for select to authenticated
using (
  public.is_pharmacy_member(pharmacy_id)
  and (
    created_by = auth.uid()
    or public.is_pharmacy_admin(pharmacy_id)
  )
);

create policy support_conversations_update_admin
on public.support_conversations for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));

create policy support_messages_read
on public.support_messages for select to authenticated
using (
  public.is_pharmacy_member(pharmacy_id)
  and exists (
    select 1
    from public.support_conversations conversation
    where conversation.id = support_messages.conversation_id
      and conversation.pharmacy_id = support_messages.pharmacy_id
      and (
        conversation.created_by = auth.uid()
        or public.is_pharmacy_admin(conversation.pharmacy_id)
      )
  )
);

create policy support_messages_insert
on public.support_messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and public.is_pharmacy_member(pharmacy_id)
  and exists (
    select 1
    from public.support_conversations conversation
    where conversation.id = support_messages.conversation_id
      and conversation.pharmacy_id = support_messages.pharmacy_id
      and (
        conversation.created_by = auth.uid()
        or public.is_pharmacy_admin(conversation.pharmacy_id)
      )
  )
);

create function public.create_support_conversation(
  p_pharmacy_id uuid,
  p_subject text,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_conversation_id uuid;
begin
  if v_user_id is null or not public.is_pharmacy_member(p_pharmacy_id) then
    raise exception 'Active pharmacy membership is required';
  end if;
  if p_subject is null or length(btrim(p_subject)) not between 1 and 180 then
    raise exception 'A subject between 1 and 180 characters is required';
  end if;
  if p_body is null or length(btrim(p_body)) not between 1 and 5000 then
    raise exception 'A message between 1 and 5000 characters is required';
  end if;

  insert into public.support_conversations (
    pharmacy_id,
    created_by,
    subject
  )
  values (
    p_pharmacy_id,
    v_user_id,
    btrim(p_subject)
  )
  returning id into v_conversation_id;

  insert into public.support_messages (
    pharmacy_id,
    conversation_id,
    sender_id,
    body
  )
  values (
    p_pharmacy_id,
    v_conversation_id,
    v_user_id,
    btrim(p_body)
  );

  return v_conversation_id;
end;
$$;

revoke all on function public.create_support_conversation(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.create_support_conversation(uuid, text, text)
  to authenticated;

create function public.bump_support_conversation_on_message()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  update public.support_conversations
  set updated_at = now(),
      status = 'open'
  where id = new.conversation_id
    and pharmacy_id = new.pharmacy_id;
  return new;
end;
$$;

revoke all on function public.bump_support_conversation_on_message()
  from public, anon, authenticated;

create trigger support_messages_bump_conversation
after insert on public.support_messages
for each row execute function public.bump_support_conversation_on_message();

create trigger support_conversations_touch_updated_at
before update on public.support_conversations
for each row execute function public.touch_updated_at();

notify pgrst, 'reload schema';

commit;
