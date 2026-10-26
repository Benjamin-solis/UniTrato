-- Evita que un vendedor pueda alterar comprador, producto o cantidad de un interés.
create or replace function public.reject_product_interest(p_interest_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.product_interests set status = 'rejected'
  where id = p_interest_id and seller_id = (select auth.uid()) and status = 'pending';
  if not found then raise exception 'El interés no existe o ya fue procesado.'; end if;
end;
$$;
revoke all on function public.reject_product_interest(uuid) from public;
grant execute on function public.reject_product_interest(uuid) to authenticated;

drop policy if exists "Vendedor confirma interés" on public.product_interests;
drop policy if exists "Editar reseña propia" on public.reviews;
