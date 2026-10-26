-- Permisos de tabla para que las políticas RLS de product_images puedan evaluarse.
-- RLS sigue restringiendo qué filas puede leer o modificar cada usuario.
grant select, insert, update, delete on table public.product_images to authenticated;
