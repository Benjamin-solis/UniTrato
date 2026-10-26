
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'

type Product = {
  id: string
  seller_id: string
  title: string
  description: string
  price_clp: number
  category: string
  status: string
  image_path: string | null
}

const categories = [
  'Libros',
  'Tecnología',
  'Ropa',
  'Muebles',
  'Deportes',
  'Otros',
]

const MAX_IMAGE_SIZE = 5 * 1024 * 1024

const imageExtensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Ha ocurrido un error inesperado.'
}

function validateImage(file: File): void {
  if (!imageExtensions[file.type]) {
    throw new Error('Solo se permiten imágenes JPG, PNG o WebP.')
  }

  if (file.size > MAX_IMAGE_SIZE) {
    throw new Error('La fotografía no puede superar los 5 MB.')
  }

  if (file.size === 0) {
    throw new Error('La fotografía está vacía.')
  }
}

function getImageUrl(path: string): string {
  const { data } = supabase.storage
    .from('product-images')
    .getPublicUrl(path)

  return data.publicUrl
}

export default function Products() {
  const [products, setProducts] = useState<Product[]>([])
  const [userId, setUserId] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [category, setCategory] = useState('Libros')
  const [newImage, setNewImage] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')

  const [saving, setSaving] = useState(false)
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Crear vista previa de la fotografía
  useEffect(() => {
    if (!newImage) {
      setPreviewUrl('')
      return
    }

    const url = URL.createObjectURL(newImage)
    setPreviewUrl(url)

    return () => URL.revokeObjectURL(url)
  }, [newImage])

  // Consultar las publicaciones disponibles
  const loadProducts = useCallback(async () => {
    setLoading(true)

    const { data, error: fetchError } = await supabase
      .from('products')
      .select(`
        id,
        seller_id,
        title,
        description,
        price_clp,
        category,
        status,
        image_path
      `)
      .eq('status', 'available')
      .order('created_at', { ascending: false })

    if (fetchError) {
      setError(fetchError.message)
    } else {
      setProducts(data ?? [])
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    async function initialize() {
      const { data } = await supabase.auth.getUser()
      setUserId(data.user?.id ?? null)
    }

    void initialize()
    void loadProducts()
  }, [loadProducts])

  // Subir una fotografía a la carpeta
  // del usuario y del producto
  async function uploadProductImage(
    productId: string,
    file: File,
    sellerId: string,
  ) {
    validateImage(file)

    const extension = imageExtensions[file.type]
    const imageId = crypto.randomUUID()

    const path = `${sellerId}/${productId}/${imageId}.${extension}`

    const { error: uploadError } = await supabase.storage
      .from('product-images')
      .upload(path, file, {
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      throw new Error(uploadError.message)
    }

    // Guardar la ruta de la foto en products
    const { error: updateError } = await supabase
      .from('products')
      .update({ image_path: path })
      .eq('id', productId)
      .eq('seller_id', sellerId)
      .select('id')
      .single()

    if (updateError) {
      throw new Error(
        'La imagen se subió, pero no se pudo asociar al producto: ' +
        updateError.message,
      )
    }
  }

  // Crear una publicación nueva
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

    try {
      if (newImage) validateImage(newImage)

      setSaving(true)

      const { data: authData, error: authError } =
        await supabase.auth.getUser()

      if (authError || !authData.user) {
        throw new Error('Debes iniciar sesión para publicar.')
      }

      const { data: product, error: insertError } = await supabase
        .from('products')
        .insert({
          title: title.trim(),
          description: description.trim(),
          price_clp: priceNumber,
          category,
        })
        .select('id')
        .single()

      if (insertError || !product) {
        throw new Error(
          insertError?.message ?? 'No se pudo crear la publicación.',
        )
      }

      let imageWarning = ''

      if (newImage) {
        try {
          await uploadProductImage(
            product.id,
            newImage,
            authData.user.id,
          )
        } catch (imageError) {
          imageWarning = getErrorMessage(imageError)
        }
      }

      setTitle('')
      setDescription('')
      setPrice('')
      setCategory('Libros')
      setNewImage(null)

      await loadProducts()

      if (imageWarning) {
        setSuccess('Producto publicado, pero sin fotografía.')
        setError(imageWarning)
      } else {
        setSuccess('¡Producto publicado correctamente!')
      }
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  // Agregar fotografía a una publicación existente
  async function addImageToProduct(product: Product, file: File) {
    setError('')
    setSuccess('')

    if (!userId || product.seller_id !== userId) {
      setError('No puedes modificar este producto.')
      return
    }

    try {
      validateImage(file)
      setUploadingId(product.id)

      await uploadProductImage(product.id, file, userId)
      await loadProducts()

      setSuccess('¡Fotografía agregada correctamente!')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setUploadingId(null)
    }
  }

  return (
    <section style={{ marginTop: 40 }}>
      <h2>Publicar un producto</h2>

      <form
        onSubmit={publishProduct}
        style={{ display: 'grid', gap: 12 }}
      >
        <label htmlFor="product-title">Nombre del producto</label>
        <input
          id="product-title"
          type="text"
          required
          minLength={3}
          maxLength={100}
          placeholder="Ej: iPhone 15"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        <label htmlFor="product-description">Descripción</label>
        <textarea
          id="product-description"
          rows={4}
          maxLength={2000}
          placeholder="Estado y detalles del producto..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <label htmlFor="product-price">Precio (CLP)</label>
        <input
          id="product-price"
          type="number"
          min={1}
          step={1}
          required
          placeholder="150000"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />

        <label htmlFor="product-category">Categoría</label>
        <select
          id="product-category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>

        <label htmlFor="product-image">
          Fotografía del producto (opcional)
        </label>
        <input
          id="product-image"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            setNewImage(e.target.files?.[0] ?? null)
          }}
        />

        {previewUrl && (
          <img
            src={previewUrl}
            alt="Vista previa del producto"
            style={{
              width: '100%',
              maxHeight: 260,
              objectFit: 'contain',
              borderRadius: 12,
            }}
          />
        )}

        <button type="submit" disabled={saving}>
          {saving ? 'Publicando...' : 'Publicar producto'}
        </button>
      </form>

      {error && (
        <p role="alert" style={{ color: '#f87171' }}>
          {error}
        </p>
      )}

      {success && (
        <p role="status" style={{ color: '#4ade80' }}>
          {success}
        </p>
      )}

      <hr style={{ margin: '32px 0' }} />

      <h2>Productos disponibles</h2>

      {loading && <p>Cargando productos...</p>}

      {!loading && products.length === 0 && (
        <p>Todavía no hay publicaciones disponibles.</p>
      )}

      {products.map((product) => (
        <article
          key={product.id}
          style={{
            border: '1px solid #555',
            borderRadius: 12,
            padding: 16,
            marginBottom: 16,
            textAlign: 'left',
          }}
        >
          {product.image_path && (
            <img
              src={getImageUrl(product.image_path)}
              alt={product.title}
              loading="lazy"
              style={{
                width: '100%',
                maxHeight: 280,
                objectFit: 'contain',
                borderRadius: 10,
              }}
            />
          )}

          <h3>{product.title}</h3>
          <p>{product.description}</p>

          <p>
            <strong>
              ${product.price_clp.toLocaleString('es-CL')}
            </strong>
          </p>

          <p>Categoría: {product.category}</p>
          <p>Estado: Disponible</p>

          {product.seller_id === userId &&
            !product.image_path && (
              <div>
                <label>
                  Agregar fotografía
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingId === product.id}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''

                      if (file) {
                        void addImageToProduct(product, file)
                      }
                    }}
                  />
                </label>

                {uploadingId === product.id && (
                  <p>Subiendo fotografía...</p>
                )}
              </div>
            )}
        </article>
      ))}
    </section>
  )
}
