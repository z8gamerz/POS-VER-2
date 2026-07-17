
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
revoke execute on function public.current_branch() from public, anon;
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.checkout_order(uuid, text, jsonb) from public, anon;
revoke execute on function public.approve_allocation(uuid) from public, anon;

grant execute on function public.checkout_order(uuid, text, jsonb) to authenticated;
grant execute on function public.approve_allocation(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
grant execute on function public.current_branch() to authenticated;
grant execute on function public.is_staff() to authenticated;
