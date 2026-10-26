-- UniTrato: configuración de Storage alineada con el frontend.
-- El bucket product-images es público intencionalmente para permitir que
-- las tarjetas del marketplace carguen sus imágenes mediante getPublicUrl().
-- La escritura y eliminación siguen restringidas por las políticas de
-- storage.objects para carpetas propias del usuario autenticado.

update storage.buckets
set
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[]
where id = 'product-images';

-- La tabla seller_contacts y la función get_product_whatsapp se mantienen
-- protegidas en Supabase: los usuarios solo gestionan su propio contacto y
-- el número se entrega mediante la función privada únicamente cuando el
-- producto está disponible, el vendedor lo autorizó y el comprador tiene
-- el correo confirmado.
