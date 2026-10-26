-- Permisos de tabla y RPC para contactar vendedores y registrar intereses.
-- Las políticas RLS y la función siguen restringiendo qué operaciones se permiten.
grant select, insert, update, delete on table public.product_interests to authenticated;
grant execute on function public.get_product_whatsapp(uuid) to authenticated;
