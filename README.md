<div align="center">

# UniTrato

**Compraventa verificada entre estudiantes universitarios.**
Publica lo que ya no usas, encuentra lo que necesitas y trata con gente de tu propia universidad.

![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20Postgres%20%2B%20Storage-3FCF8E?logo=supabase&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-instalable-5A0FC8)
![Estado](https://img.shields.io/badge/estado-MVP%20funcional-2ea44f)

</div>

---

## El problema

Comprar y vender entre estudiantes hoy pasa por grupos de WhatsApp y redes sociales: no sabes si la otra persona realmente estudia contigo, no hay reputación que consultar y las publicaciones se pierden entre mensajes.

UniTrato concentra eso en un solo marketplace donde **cada cuenta está verificada con correo institucional** y donde la reputación se construye únicamente con **ventas confirmadas**.

## Qué hace

**Acceso sin contraseñas**

- Ingreso con código de 6 dígitos enviado al correo institucional (OTP de Supabase Auth).
- Solo se admiten dominios autorizados: `miuandes.cl`, `uc.cl`, `estudiante.uc.cl`, `alumni.uc.cl` y `alumnos.uai.cl`.
- Cada publicación queda asociada a la universidad de la cuenta, y el marketplace se puede filtrar por universidad.

**Para quien vende**

- Publica un producto con hasta 5 fotografías, precio en CLP, categoría, descripción y **cantidad de unidades** disponibles.
- Gestiona sus publicaciones desde *Mis publicaciones*: editar, eliminar y revisar interesados.
- Recibe solicitudes de compra y las **confirma o rechaza**; al confirmar se descuenta el stock en una sola operación atómica.
- Decide si los compradores pueden escribirle por **WhatsApp**, y su número solo se entrega a quien ya mostró interés en una publicación.

**Para quien compra**

- Explora con búsqueda por texto, filtros de categoría, universidad y rango de precio, y orden por precio o por fecha.
- Solicita una cantidad específica, obtiene el contacto del vendedor y confirma la compra.
- Deja una **reseña** después de la venta, que alimenta la reputación pública del vendedor.

**Experiencia**

- Interfaz mobile-first en español de Chile, con tema claro, oscuro o automático.
- Instalable como app (PWA) con manifest, iconos y service worker propio.
- Splash de arranque y sesión persistente en el dispositivo.

## Stack

| Capa | Tecnología |
| --- | --- |
| Interfaz | React 19 + TypeScript 6, CSS propio (sin framework de UI) |
| Build | Vite 8 (build estático, sin servidor propio) |
| Datos y sesión | Supabase: Postgres, Auth por OTP, Storage y Row Level Security |
| Distribución | PWA instalable (`manifest.webmanifest` + service worker) |

## Cómo funciona por dentro

**Modelo de datos** (`supabase/migrations`)

| Tabla | Para qué |
| --- | --- |
| `universities` | Catálogo de universidades admitidas |
| `profiles` | Nombre, apellido, avatar y universidad del estudiante |
| `products` | Publicaciones: precio, categoría, descripción, stock e imagen principal |
| `product_images` | Galería de hasta varias fotos por publicación |
| `product_interests` | Solicitudes de compra con cantidad y estado (`pending`, `confirmed`, `rejected`) |
| `reviews` | Reseñas ligadas a una venta concreta |
| `seller_contacts` | Preferencia del vendedor sobre exponer su WhatsApp |

**Seguridad**

- **RLS activo en todas las tablas**: cada estudiante solo puede modificar lo suyo, y los permisos de tabla se otorgan al rol `authenticated`.
- Las operaciones sensibles viven en funciones `security definer` con `search_path` fijo:
  - `confirm_product_interest` — confirma la venta y descuenta stock en una transacción.
  - `reject_product_interest` — rechaza solo intereses propios y pendientes.
  - `get_product_whatsapp` — entrega el número únicamente al comprador que ya registró interés.
- El bucket `product-images` es de lectura pública para que las tarjetas carguen rápido, pero la escritura queda limitada a la carpeta del usuario autenticado.
- El dominio del correo se valida en el cliente **y** la sesión depende del OTP, no de un formulario de registro libre.

## Correrlo localmente

Necesitas Node 20+ y un proyecto de Supabase con el esquema de `supabase/migrations` aplicado.

```bash
npm install
npm run dev
```

Crea un `.env.local` con las credenciales de tu proyecto:

```bash
VITE_SUPABASE_URL=https://<tu-proyecto>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<tu-publishable-key>
```

> Usa siempre la *publishable* / *anon* key: la seguridad real la imponen las políticas RLS, nunca una clave secreta en el frontend.

Scripts disponibles:

```bash
npm run dev      # servidor de desarrollo
npm run build    # tsc + build de producción en dist/
npm run preview  # sirve el build
npm run lint     # ESLint
```

## Estructura

```
src/
  App.tsx                       Acceso (correo → código), sesión, tema e instalación PWA
  components/
    Products.tsx                Marketplace completo: explorar, publicar, perfil, interesados y reseñas
    WhatsAppSettings.tsx        Preferencia de contacto del vendedor
    marketplace.css             Sistema visual del marketplace
  lib/supabase.ts               Cliente de Supabase
supabase/migrations/            Esquema, políticas RLS, RPC y configuración de Storage
public/                         Manifest, iconos y service workers de la PWA
```

## Estado y próximos pasos

MVP funcional de punta a punta: acceso verificado, publicación, interés, venta confirmada y reseña.

Ideas para la siguiente iteración:

- Avisos cuando alguien se interesa en una publicación.
- Mensajería dentro de la app, para no depender de WhatsApp.
- Compresión de imágenes antes de subirlas.
- Favoritos y alertas de búsqueda.
- Moderación y reporte de publicaciones.

## Autor

Benjamín Solís · [github.com/Benjamin-solis](https://github.com/Benjamin-solis)
