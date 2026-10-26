-- Registro de interés y confirmación de venta para habilitar reseñas confiables.
create table if not exists public.product_interests (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique (product_id, buyer_id),
  check (buyer_id <> seller_id)
);

create index if not exists product_interests_seller_idx on public.product_interests(seller_id, status, created_at desc);
alter table public.product_interests enable row level security;

drop policy if exists "Ver intereses propios" on public.product_interests;
create policy "Ver intereses propios" on public.product_interests for select to authenticated
  using (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()));

drop policy if exists "Crear interés por producto" on public.product_interests;
create policy "Crear interés por producto" on public.product_interests for insert to authenticated
  with check (buyer_id = (select auth.uid()) and exists (
    select 1 from public.products p where p.id = product_interests.product_id
      and p.seller_id = product_interests.seller_id and p.status = 'available'
      and p.seller_id <> (select auth.uid())
  ));

drop policy if exists "Vendedor confirma interés" on public.product_interests;
create policy "Vendedor confirma interés" on public.product_interests for update to authenticated
  using (seller_id = (select auth.uid()))
  with check (seller_id = (select auth.uid()) and status in ('confirmed', 'rejected'));

drop policy if exists "Eliminar interés propio" on public.product_interests;
create policy "Eliminar interés propio" on public.product_interests for delete to authenticated
  using (buyer_id = (select auth.uid()));

drop policy if exists "Crear reseña de venta propia" on public.reviews;
create policy "Crear reseña de venta propia" on public.reviews
  for insert to authenticated
  with check (reviewer_id = (select auth.uid()) and exists (
    select 1 from public.product_interests i
    where i.product_id = reviews.product_id and i.buyer_id = reviews.reviewer_id
      and i.seller_id = reviews.reviewed_user_id and i.status = 'confirmed'
  ));
