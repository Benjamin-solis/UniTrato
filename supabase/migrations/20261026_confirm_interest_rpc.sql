-- Confirma una venta y descuenta stock en una sola operación segura.
create or replace function public.confirm_product_interest(p_interest_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  interest_row public.product_interests%rowtype;
  product_row public.products%rowtype;
begin
  select * into interest_row from public.product_interests
    where id = p_interest_id and seller_id = (select auth.uid()) and status = 'pending'
    for update;
  if not found then raise exception 'El interés no existe o ya fue procesado.'; end if;

  select * into product_row from public.products where id = interest_row.product_id for update;
  if not found or product_row.status <> 'available' then raise exception 'El producto ya no está disponible.'; end if;
  if product_row.quantity < interest_row.requested_quantity then raise exception 'No hay suficientes unidades disponibles.'; end if;

  update public.products set
    quantity = product_row.quantity - interest_row.requested_quantity,
    status = case when product_row.quantity - interest_row.requested_quantity = 0 then 'sold' else status end
    where id = product_row.id;
  update public.product_interests set status = 'confirmed', confirmed_at = now() where id = interest_row.id;
end;
$$;

revoke all on function public.confirm_product_interest(uuid) from public;
grant execute on function public.confirm_product_interest(uuid) to authenticated;
