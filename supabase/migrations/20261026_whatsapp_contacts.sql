-- UniTrato: configuración de Storage alineada con el frontend.
-- El bucket product-images es público intencionalmente para permitir que
-- las tarjetas del marketplace carguen sus imágenes mediante getPublicUrl().
-- La escritura y eliminación siguen restringidas por las políticas de
-- storage.objects para carpetas propias del usuario autenticado.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = excluded.allowed_mime_types;

update storage.buckets
set
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[]
where id = 'product-images';

drop policy if exists "Public read product images" on storage.objects;
create policy "Public read product images"
on storage.objects for select
using (bucket_id = 'product-images');

drop policy if exists "Users upload own product images" on storage.objects;
create policy "Users upload own product images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users update own product images" on storage.objects;
create policy "Users update own product images"
on storage.objects for update to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users delete own product images" on storage.objects;
create policy "Users delete own product images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- La tabla seller_contacts y la función get_product_whatsapp se mantienen
-- protegidas en Supabase: los usuarios solo gestionan su propio contacto y
-- el número se entrega mediante la función privada únicamente cuando el
-- producto está disponible, el vendedor lo autorizó y el comprador tiene
-- el correo confirmado.
