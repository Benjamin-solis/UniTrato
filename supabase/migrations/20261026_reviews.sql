-- Reseñas posteriores a una venta.
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  reviewed_user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (product_id, reviewer_id),
  check (reviewer_id <> reviewed_user_id)
);

create index if not exists reviews_reviewed_user_idx on public.reviews(reviewed_user_id, created_at desc);
alter table public.reviews enable row level security;

drop policy if exists "Ver reseñas de usuarios autenticados" on public.reviews;
create policy "Ver reseñas de usuarios autenticados" on public.reviews
  for select to authenticated using (true);

drop policy if exists "Crear reseña de venta propia" on public.reviews;
create policy "Crear reseña de venta propia" on public.reviews
  for insert to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and exists (
      select 1 from public.products p
      where p.id = reviews.product_id
        and p.seller_id = reviews.reviewed_user_id
        and p.status = 'sold'
    )
  );

drop policy if exists "Editar reseña propia" on public.reviews;
create policy "Editar reseña propia" on public.reviews
  for update to authenticated using (reviewer_id = (select auth.uid()))
  with check (reviewer_id = (select auth.uid()));

drop policy if exists "Eliminar reseña propia" on public.reviews;
create policy "Eliminar reseña propia" on public.reviews
  for delete to authenticated using (reviewer_id = (select auth.uid()));
