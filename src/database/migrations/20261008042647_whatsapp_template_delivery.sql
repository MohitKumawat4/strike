-- Window expiry selects template delivery in the worker; it must not block queue claims.
create or replace function public.strike_claim_delivery(p_owner uuid,p_user uuid default null)
returns setof public.delivery_outbox language plpgsql security invoker set search_path='' as $$
begin
 update public.delivery_outbox d set status=r.status,delivered_at=case when r.status='delivered' then r.occurred_at else d.delivered_at end,error_code=r.error_code from public.delivery_receipts r where d.provider_message_id=r.provider_message_id and d.status in ('sending','unknown','accepted');
 update public.email_messages m set processing_status='DELIVERED' from public.delivery_outbox d where d.message_id=m.id and d.status='delivered' and m.processing_status<>'DELIVERED';
 update public.delivery_outbox set status='unknown',error_code='SEND_INTERRUPTED',lease_owner=null,lease_expires_at=null
 where status='sending' and lease_expires_at<now();
 return query update public.delivery_outbox d set status='sending',lease_owner=p_owner,lease_expires_at=now()+interval '2 minutes',attempts=attempts+1,updated_at=now()
 where d.id=(select q.id from public.delivery_outbox q join public.user_settings s on s.user_id=q.user_id
 where q.status='pending' and (p_user is null or q.user_id=p_user)
 and coalesce((s.notification_preferences->'pipeline'->>'send_whatsapp')::boolean,not coalesce((s.notification_preferences->>'disable_processing')::boolean,false))
 and coalesce((s.notification_preferences->>'notify_on_important')::boolean,true)
 order by q.updated_at for update of q skip locked limit 1) returning d.*;
end $$;

