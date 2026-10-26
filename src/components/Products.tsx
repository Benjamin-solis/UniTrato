
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'

type Product = {
  id: string
  title: string
  description: string
  price_clp: number
  category: string
  status: string
}

const categories = [
  'Libros',
  'Tecnología',
  'Ropa',
  'Muebles',
  'Deportes',
  'Otros',
]

export default function Products() {
  const [products, setProducts] = useState<Product[]>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [category, setCategory] = useState('Libros')

  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Obtener publicaciones desde Supabase
  const loadProducts = useCallback(async () => {
    setLoading(true)

    const { data, error: fetchError } = await supabase
      .from('products')
      .select('id, title, description, price_clp, category, status')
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
    void loadProducts()
  }, [loadProducts])

  // Crear una nueva publicación
  async function publishProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    setError('')
    setSuccess('')

    const priceNumber = Number(price)

    if (!Number.isSafeInteger(priceNumber) || priceNumber <= 0) {
      setError('Ingresa un precio válido en pesos chilenos.')
      return
    }

    if (title.trim().length < 3) {
      setError('El título debe tener al menos 3 caracteres.')
      return
    }

    setSaving(true)

    const { error: insertError } = await supabase
      .from('products')
      .insert({
        title: title.trim(),
        description: description.trim(),
        price_clp: priceNumber,
        category,
      })

    setSaving(false)

    if (insertError) {
      setError(insertError.message)
      return
    }

    setSuccess('¡Producto publicado correctamente!')

    setTitle('')
    setDescription('')
    setPrice('')
    setCategory('Libros')

    await loadProducts()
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
          placeholder="Ej: Libro de Cálculo I"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        <label htmlFor="product-description">Descripción</label>
        <textarea
          id="product-description"
          maxLength={2000}
          placeholder="Describe el estado y los detalles del producto..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
        />

        <label htmlFor="product-price">Precio (CLP)</label>
        <input
          id="product-price"
          type="number"
          required
          min={1}
          step={1}
          placeholder="12000"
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

        <button type="submit" disabled={saving}>
          {saving ? 'Publicando...' : 'Publicar producto'}
        </button>
      </form>

      {error && <p role="alert" style={{ color: '#f87171' }}>{error}</p>}
      {success && <p role="status" style={{ color: '#4ade80' }}>{success}</p>}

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
          <h3>{product.title}</h3>
          <p>{product.description}</p>
          <p>
            <strong>
              ${product.price_clp.toLocaleString('es-CL')}
            </strong>
          </p>
          <p>Categoría: {product.category}</p>
          <p>Estado: Disponible</p>
        </article>
      ))}
    </section>
  )
}
