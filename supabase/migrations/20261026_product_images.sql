-- Galería de fotografías por publicación.
-- La primera imagen puede seguir viviendo en products.image_path durante la
-- transición; esta tabla permite agregar imágenes adicionales sin romper el MVP.

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  image_path text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint product_images_sort_order_nonnegative check (sort_order >= 0),
  constraint product_images_path_not_empty check (length(trim(image_path)) > 0)
);

create index if not exists product_images_product_id_idx
  on public.product_images(product_id, sort_order, created_at);

alter table public.product_images enable row level security;

drop policy if exists "Ver imagenes de productos disponibles" on public.product_images;
create policy "Ver imagenes de productos disponibles"
  on public.product_images for select
  to authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_images.product_id
        and (p.status = 'available' or p.seller_id = (select auth.uid()))
    )
  );

drop policy if exists "Subir imagenes de mis productos" on public.product_images;
create policy "Subir imagenes de mis productos"
  on public.product_images for insert
  to authenticated
  with check (
    seller_id = (select auth.uid())
    and exists (
      select 1 from public.products p
      where p.id = product_images.product_id
        and p.seller_id = (select auth.uid())
    )
  );

drop policy if exists "Editar imagenes de mis productos" on public.product_images;
create policy "Editar imagenes de mis productos"
  on public.product_images for update
  to authenticated
  using (seller_id = (select auth.uid()))
  with check (seller_id = (select auth.uid()));

drop policy if exists "Eliminar imagenes de mis productos" on public.product_images;
create policy "Eliminar imagenes de mis productos"
  on public.product_images for delete
  to authenticated
  using (seller_id = (select auth.uid()));
