import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import WhatsAppSettings from './WhatsAppSettings'

type Product = {
  id: string
  seller_id: string
  title: string
  description: string
  price_clp: number
  category: string
  status: 'available' | 'sold' | 'hidden'
  image_path: string | null
  created_at: string
}

const categories = [
  'Libros', 'Tecnología', 'Ropa', 'Muebles', 'Deportes', 'Otros',
]
const imageExtensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
const MAX_IMAGE_SIZE = 5 * 1024 * 1024

type CatalogTab = 'explore' | 'mine'
type SortOrder = 'recent' | 'price-asc' | 'price-desc'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.'
}

function validateImage(file: File): void {
  if (!imageExtensions[file.type]) {
    throw new Error('Solo se permiten imágenes JPG, PNG o WebP.')
  }
  if (file.size === 0 || file.size > MAX_IMAGE_SIZE) {
    throw new Error('La imagen debe pesar entre 1 byte y 5 MB.')
  }
}

function publicImageUrl(path: string): string {
  return supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl
}

export default function Products() {
  const [products, setProducts] = useState<Product[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const [universities, setUniversities] = useState<{ id: string; name: string }[]>([])
  const [universityBySeller, setUniversityBySeller] = useState<Record<string, string>>({})
  const [catalogTab, setCatalogTab] = useState<CatalogTab>('explore')
  const [searchTerm, setSearchTerm] = useState('')
  const [filterCategory, setFilterCategory] = useState('all')
  const [filterUniversity, setFilterUniversity] = useState('all')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [contactingId, setContactingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [category, setCategory] = useState('Libros')
  const [newImage, setNewImage] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editPrice, setEditPrice] = useState('')
  const [editCategory, setEditCategory] = useState('Libros')

  useEffect(() => {
    if (!newImage) {
      setPreviewUrl('')
      return
    }
    const url = URL.createObjectURL(newImage)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [newImage])

  const loadProducts = useCallback(async () => {
    setLoading(true)
    const { data, error: fetchError } = await supabase
      .from('products')
      .select('id, seller_id, title, description, price_clp, category, status, image_path, created_at')
      .order('created_at', { ascending: false })

    if (fetchError) setError(fetchError.message)
    else setProducts((data ?? []) as Product[])
    setLoading(false)
  }, [])

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      setUserId(data.user?.id ?? null)
    })
    void loadProducts()

    // Unimos los perfiles con las universidades para mostrar la institución
    // del vendedor. Para el MVP esta consulta es simple; al crecer el catálogo
    // se sustituirá por una consulta paginada desde Supabase.
    async function loadUniversityLookup() {
      const [{ data: profiles, error: profilesError },
        { data: universityRows, error: universitiesError }] = await Promise.all([
        supabase.from('profiles').select('id, university_id'),
        supabase.from('universities').select('id, name').eq('is_active', true),
      ])

      if (profilesError || universitiesError) {
        setError(profilesError?.message ?? universitiesError?.message ?? 'Error cargando universidades.')
        return
      }

      const rows = universityRows ?? []
      const names = Object.fromEntries(rows.map((university) => [university.id, university.name]))
      const sellerNames = Object.fromEntries((profiles ?? []).map((profile) => [
        profile.id,
        names[profile.university_id] ?? 'Universidad no disponible',
      ]))
      setUniversities(rows)
      setUniversityBySeller(sellerNames)
    }
    void loadUniversityLookup()
  }, [loadProducts])

  // Filtros del catálogo: las publicaciones vendidas solo se muestran a su dueño
  // en "Mis publicaciones". Los filtros son locales para el MVP.
  const visibleProducts = useMemo(() => {
    const term = searchTerm.trim().toLocaleLowerCase('es-CL')
    const minimum = minPrice.trim() === '' ? null : Number(minPrice)
    const maximum = maxPrice.trim() === '' ? null : Number(maxPrice)

    return products
      .filter((product) => {
        if (catalogTab === 'mine') return product.seller_id === userId
        return product.status === 'available'
      })
      .filter((product) => !term ||
        `${product.title} ${product.description}`.toLocaleLowerCase('es-CL').includes(term))
      .filter((product) => filterCategory === 'all' || product.category === filterCategory)
      .filter((product) => filterUniversity === 'all' ||
        universityBySeller[product.seller_id] === filterUniversity)
      .filter((product) => minimum === null ||
        (Number.isFinite(minimum) && product.price_clp >= minimum))
      .filter((product) => maximum === null ||
        (Number.isFinite(maximum) && product.price_clp <= maximum))
      .sort((a, b) => {
        if (sortOrder === 'price-asc') return a.price_clp - b.price_clp
        if (sortOrder === 'price-desc') return b.price_clp - a.price_clp
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      })
  }, [products, userId, catalogTab, searchTerm, filterCategory,
    filterUniversity, universityBySeller, minPrice, maxPrice, sortOrder])

  // Siempre crea un archivo nuevo. Si ya había foto, la elimina DESPUÉS
  // de actualizar el producto para no dejar la publicación sin imagen.
  async function uploadImage(
    productId: string,
    sellerId: string,
    file: File,
    previousPath: string | null = null,
  ): Promise<string | null> {
    validateImage(file)
    const extension = imageExtensions[file.type]
    const path = `${sellerId}/${productId}/${crypto.randomUUID()}.${extension}`

    const { error: uploadError } = await supabase.storage
      .from('product-images')
      .upload(path, file, { contentType: file.type, upsert: false })
    if (uploadError) throw new Error(uploadError.message)

    const { error: updateError } = await supabase
      .from('products')
      .update({ image_path: path })
      .eq('id', productId)
      .eq('seller_id', sellerId)
      .select('id')
      .single()

    if (updateError) {
      await supabase.storage.from('product-images').remove([path])
      throw new Error('No se pudo asociar la fotografía: ' + updateError.message)
    }

    if (previousPath) {
      const { error: cleanupError } = await supabase.storage
        .from('product-images')
        .remove([previousPath])
      if (cleanupError) {
        return 'La foto nueva se guardó, pero no se pudo borrar la anterior de Storage.'
      }
    }
    return null
  }

  async function publishProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSuccess('')
    const priceNumber = Number(price)
    if (!Number.isSafeInteger(priceNumber) || priceNumber <= 0) {
      setError('Ingresa un precio válido en pesos chilenos.')
      return
    }
    if (title.trim().length < 3 || title.trim().length > 100) {
      setError('El título debe tener entre 3 y 100 caracteres.')
      return
    }

    setSaving(true)
    try {
      if (newImage) validateImage(newImage)
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError || !authData.user) throw new Error('Inicia sesión para publicar.')

      const { data: product, error: insertError } = await supabase
        .from('products')
        .insert({
          title: title.trim(),
          description: description.trim(),
          price_clp: priceNumber,
          category,
        })
        .select('id, seller_id')
        .single()
      if (insertError || !product) {
        throw new Error(insertError?.message ?? 'No se pudo crear el producto.')
      }

      let imageWarning: string | null = null
      if (newImage) {
        try {
          imageWarning = await uploadImage(product.id, product.seller_id, newImage)
        } catch (photoError) {
          imageWarning = errorText(photoError)
        }
      }

      setTitle('')
      setDescription('')
      setPrice('')
      setCategory('Libros')
      setNewImage(null)
      await loadProducts()
      setSuccess(imageWarning ? 'Producto creado, pero revisa su foto.' : '¡Producto publicado!')
      if (imageWarning) setError(imageWarning)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  // Abrir WhatsApp únicamente si el vendedor autorizó compartir su contacto.
  async function contactSeller(product: Product) {
    if (product.seller_id === userId || product.status !== 'available') return

    setError('')
    setSuccess('')
    setContactingId(product.id)

    // Abrir inmediatamente evita que el navegador bloquee la pestaña
    // cuando finaliza la consulta asíncrona a Supabase.
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null

    try {
      const { data: phone, error: contactError } = await supabase
        .rpc('get_product_whatsapp', { p_product_id: product.id })

      if (contactError) throw new Error(contactError.message)
      if (typeof phone !== 'string' || !/^569\d{8}$/.test(phone)) {
        throw new Error('Este vendedor aún no habilita el contacto por WhatsApp.')
      }

      const message = `¡Hola! Vi tu publicación de ${product.title} en UniTrato por $${product.price_clp.toLocaleString('es-CL')}. ¿Sigue disponible?`
      const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
      if (tab) tab.location.replace(url)
      else window.location.assign(url)
    } catch (err) {
      tab?.close()
      setError(errorText(err))
    } finally {
      setContactingId(null)
    }
  }

  function beginEdit(product: Product) {
    setError('')
    setSuccess('')
    setEditingId(product.id)
    setEditTitle(product.title)
    setEditDescription(product.description)
    setEditPrice(String(product.price_clp))
    setEditCategory(product.category)
  }

  async function saveEdit(e: FormEvent<HTMLFormElement>, product: Product) {
    e.preventDefault()
    if (product.seller_id !== userId) return

    const amount = Number(editPrice)
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError('El precio debe ser un entero positivo.')
      return
    }
    if (editTitle.trim().length < 3 || editTitle.trim().length > 100) {
      setError('El título debe tener entre 3 y 100 caracteres.')
      return
    }
    setBusyId(product.id)
    setError('')
    setSuccess('')
    const { error: updateError } = await supabase
      .from('products')
      .update({
        title: editTitle.trim(),
        description: editDescription.trim(),
        price_clp: amount,
        category: editCategory,
      })
      .eq('id', product.id)
      .eq('seller_id', userId)
      .select('id')
      .single()

    if (updateError) setError(updateError.message)
    else {
      setEditingId(null)
      await loadProducts()
      setSuccess('Publicación actualizada.')
    }
    setBusyId(null)
  }

  async function toggleSold(product: Product) {
    if (product.seller_id !== userId) return
    setBusyId(product.id)
    setError('')
    setSuccess('')
    const nextStatus = product.status === 'available' ? 'sold' : 'available'
    const { error: updateError } = await supabase
      .from('products')
      .update({ status: nextStatus })
      .eq('id', product.id)
      .eq('seller_id', userId)
      .select('id')
      .single()

    if (updateError) setError(updateError.message)
    else {
      await loadProducts()
      setSuccess(nextStatus === 'sold' ? 'Producto marcado como vendido.' : 'Producto disponible nuevamente.')
    }
    setBusyId(null)
  }

  async function changeImage(product: Product, file: File) {
    if (product.seller_id !== userId || !userId) return
    setBusyId(product.id)
    setError('')
    setSuccess('')
    try {
      const warning = await uploadImage(product.id, userId, file, product.image_path)
      await loadProducts()
      setSuccess('Fotografía actualizada.')
      if (warning) setError(warning)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusyId(null)
    }
  }

  async function deleteProduct(product: Product) {
    if (product.seller_id !== userId || !userId) return
    if (!window.confirm(`¿Eliminar definitivamente "${product.title}"?`)) return

    setBusyId(product.id)
    setError('')
    setSuccess('')
    const { error: deleteError } = await supabase
      .from('products')
      .delete()
      .eq('id', product.id)
      .eq('seller_id', userId)
      .select('id')
      .single()

    if (deleteError) {
      setError(deleteError.message)
    } else {
      setEditingId(null)
      // El producto ya fue eliminado. La política de Storage se basa
      // en owner_id y la carpeta, de modo que aún permite borrar su foto.
      if (product.image_path) {
        const { error: storageError } = await supabase.storage
          .from('product-images')
          .remove([product.image_path])
        if (storageError) {
          setError('Se eliminó el producto, pero falta limpiar su imagen en Storage: ' + storageError.message)
        }
      }
      await loadProducts()
      setSuccess('Publicación eliminada.')
    }
    setBusyId(null)
  }

  return (
    <section style={{ marginTop: 40, textAlign: 'left' }}>
      <WhatsAppSettings />
      <h2>Publicar un producto</h2>
      <form onSubmit={publishProduct} style={{ display: 'grid', gap: 12 }}>
        <label htmlFor="title">Nombre</label>
        <input id="title" required minLength={3} maxLength={100}
          value={title} onChange={(e) => setTitle(e.target.value)} />

        <label htmlFor="description">Descripción</label>
        <textarea id="description" rows={3} maxLength={2000}
          value={description} onChange={(e) => setDescription(e.target.value)} />

        <label htmlFor="price">Precio (CLP)</label>
        <input id="price" required type="number" min={1} step={1}
          value={price} onChange={(e) => setPrice(e.target.value)} />

        <label htmlFor="category">Categoría</label>
        <select id="category" value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((item) => <option key={item}>{item}</option>)}
        </select>

        <label htmlFor="image">Fotografía (opcional, máximo 5 MB)</label>
        <input id="image" type="file" accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setNewImage(e.target.files?.[0] ?? null)} />
        {previewUrl && <img src={previewUrl} alt="Vista previa"
          style={{ width: '100%', maxHeight: 260, objectFit: 'contain' }} />}

        <button type="submit" disabled={saving}>
          {saving ? 'Publicando...' : 'Publicar producto'}
        </button>
      </form>

      {error && <p role="alert" style={{ color: '#f87171' }}>{error}</p>}
      {success && <p role="status" style={{ color: '#4ade80' }}>{success}</p>}

      <hr style={{ margin: '32px 0' }} />
      <h2>Explorar productos</h2>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button type="button" aria-pressed={catalogTab === 'explore'}
          onClick={() => setCatalogTab('explore')}>
          Explorar
        </button>
        <button type="button" aria-pressed={catalogTab === 'mine'}
          onClick={() => setCatalogTab('mine')}>
          Mis publicaciones
        </button>
      </div>

      <div style={{ display: 'grid', gap: 10, marginBottom: 24 }}>
        <label htmlFor="search-products">Buscar por nombre o descripción</label>
        <input id="search-products" type="search" placeholder="Ej: iPhone, apuntes, bicicleta"
          value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />

        <label htmlFor="category-filter">Categoría</label>
        <select id="category-filter" value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}>
          <option value="all">Todas las categorías</option>
          {categories.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>

        <label htmlFor="university-filter">Universidad del vendedor</label>
        <select id="university-filter" value={filterUniversity}
          onChange={(e) => setFilterUniversity(e.target.value)}>
          <option value="all">Todas las universidades</option>
          {universities.map((university) => (
            <option key={university.id} value={university.name}>{university.name}</option>
          ))}
        </select>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div style={{ display: 'grid', gap: 6 }}>
            <label htmlFor="min-price">Precio mínimo</label>
            <input id="min-price" type="number" min={0} step={1} placeholder="0"
              value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            <label htmlFor="max-price">Precio máximo</label>
            <input id="max-price" type="number" min={0} step={1} placeholder="150000"
              value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
          </div>
        </div>

        <label htmlFor="sort-order">Ordenar por</label>
        <select id="sort-order" value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as SortOrder)}>
          <option value="recent">Más recientes</option>
          <option value="price-asc">Menor precio</option>
          <option value="price-desc">Mayor precio</option>
        </select>
        <button type="button" onClick={() => {
          setSearchTerm('')
          setFilterCategory('all')
          setFilterUniversity('all')
          setMinPrice('')
          setMaxPrice('')
          setSortOrder('recent')
        }}>Limpiar filtros</button>
      </div>

      {loading ? <p>Cargando productos...</p> : (
        <p>{visibleProducts.length} {visibleProducts.length === 1 ? 'producto encontrado' : 'productos encontrados'}</p>
      )}
      {!loading && visibleProducts.length === 0 && (
        <p>No hay productos que coincidan con los filtros.</p>
      )}

      {visibleProducts.map((product) => {
        const mine = product.seller_id === userId
        const busy = busyId === product.id

        return (
          <article key={product.id} style={{ border: '1px solid #555', borderRadius: 12,
            padding: 16, marginBottom: 16 }}>
            {product.image_path && <img src={publicImageUrl(product.image_path)}
              alt={product.title} loading="lazy"
              style={{ width: '100%', maxHeight: 280, objectFit: 'contain', borderRadius: 10 }} />}

            <h3>{product.title}</h3>
            <p>{product.description}</p>
            <p><strong>${product.price_clp.toLocaleString('es-CL')}</strong></p>
            <p>Categoría: {product.category}</p>
            <p>Universidad: {universityBySeller[product.seller_id] ?? 'No disponible'}</p>
            <p>Estado: {product.status === 'sold' ? 'Vendido' :
              product.status === 'hidden' ? 'Oculto' : 'Disponible'}</p>

            {!mine && product.status === 'available' && (
              <button type="button"
                disabled={contactingId === product.id}
                onClick={() => void contactSeller(product)}
                style={{ backgroundColor: '#138a55', color: 'white', marginBottom: 14 }}>
                {contactingId === product.id
                  ? 'Preparando WhatsApp...'
                  : 'Contactar al vendedor por WhatsApp'}
              </button>
            )}

            {mine && (
              <div style={{ display: 'grid', gap: 12 }}>
                <strong>Administrar mi publicación</strong>
                <button type="button" disabled={busy}
                  onClick={() => editingId === product.id ? setEditingId(null) : beginEdit(product)}>
                  {editingId === product.id ? 'Cancelar edición' : 'Editar datos'}
                </button>

                {editingId === product.id && (
                  <form onSubmit={(e) => void saveEdit(e, product)}
                    style={{ display: 'grid', gap: 8 }}>
                    <label>Título</label>
                    <input required minLength={3} maxLength={100} value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)} />
                    <label>Descripción</label>
                    <textarea maxLength={2000} rows={3} value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)} />
                    <label>Precio (CLP)</label>
                    <input required type="number" min={1} step={1} value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)} />
                    <label>Categoría</label>
                    <select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                      {categories.map((item) => <option key={item}>{item}</option>)}
                    </select>
                    <button type="submit" disabled={busy}>
                      {busy ? 'Guardando...' : 'Guardar cambios'}
                    </button>
                  </form>
                )}

                <label>
                  {product.image_path ? 'Cambiar fotografía' : 'Agregar fotografía'}
                  <input type="file" accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) void changeImage(product, file)
                    }} />
                </label>
                <button type="button" disabled={busy}
                  onClick={() => void toggleSold(product)}>
                  {product.status === 'available' ? 'Marcar como vendido' : 'Volver a publicar'}
                </button>
                <button type="button" disabled={busy}
                  onClick={() => void deleteProduct(product)}
                  style={{ color: '#ef4444' }}>
                  Eliminar publicación
                </button>
                {busy && <p>Procesando...</p>}
              </div>
            )}
          </article>
        )
      })}
    </section>
  )
}
