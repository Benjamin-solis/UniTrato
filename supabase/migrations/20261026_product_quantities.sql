-- Permite publicar varias unidades del mismo artículo y solicitar una cantidad.
alter table public.products
  add column if not exists quantity integer not null default 1;

alter table public.products
  drop constraint if exists products_quantity_positive;
alter table public.products
  add constraint products_quantity_positive check (quantity > 0);

alter table public.product_interests
  add column if not exists requested_quantity integer not null default 1;

alter table public.product_interests
  drop constraint if exists product_interests_requested_quantity_positive;
alter table public.product_interests
  add constraint product_interests_requested_quantity_positive check (requested_quantity > 0);
