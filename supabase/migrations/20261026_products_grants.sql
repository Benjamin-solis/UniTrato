-- Permisos de tabla para publicar y administrar productos.
-- Las políticas RLS siguen limitando las filas según el usuario autenticado.
grant select, insert, update, delete on table public.products to authenticated;
