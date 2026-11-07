import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import WhatsAppSettings from './WhatsAppSettings'
import './marketplace.css'

type Product = {
  id: string
  seller_id: string
  title: string
  description: string
  price_clp: number
  category: string
  status: 'available' | 'sold' | 'hidden'
  image_path: string | null
  quantity: number
  created_at: string
  imagePaths: string[]
}
type SellerProfile = { first_name: string | null; last_name: string | null; display_name: string | null; avatar_path: string | null }
type SellerReview = { id: string; reviewed_user_id: string; reviewer_id: string; rating: number; comment: string; created_at: string }

const categories = [
  'Libros', 'Tecnología', 'Ropa', 'Muebles', 'Deportes', 'Otros',
]
const imageExtensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
const MAX_IMAGE_SIZE = 5 * 1024 * 1024
const CATALOG_PAGE_SIZE = 24

type CatalogTab = 'explore' | 'mine'
type ActivePage = 'catalog' | 'publish' | 'settings' | 'profile'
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

async function compressImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const maxDimension = 1600
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) { bitmap.close(); return file }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.82))
  if (!blob || blob.size >= file.size) return file
  return new File([blob], file.name, { type: file.type, lastModified: file.lastModified })
}

function publicImageUrl(path: string): string {
  return supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl
}
function publicAvatarUrl(path: string): string {
  return supabase.storage.from('profile-avatars').getPublicUrl(path).data.publicUrl
}

type ProductsProps = { theme: 'light' | 'dark' | 'system'; onToggleTheme: () => void }
type Reputation = { average: number; count: number }
type ProductInterest = { id: string; product_id: string; buyer_id: string; requested_quantity: number; status: 'pending' | 'confirmed' | 'rejected' }

export default function Products({ theme, onToggleTheme }: ProductsProps) {
  const [products, setProducts] = useState<Product[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState('')
  const [universities, setUniversities] = useState<{ id: string; name: string }[]>([])
  const [universityBySeller, setUniversityBySeller] = useState<Record<string, string>>({})
  const [sellerProfiles, setSellerProfiles] = useState<Record<string, SellerProfile>>({})
  const [catalogTab, setCatalogTab] = useState<CatalogTab>('explore')
  const [activePage, setActivePage] = useState<ActivePage>('catalog')
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('')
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
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [profileFirstName, setProfileFirstName] = useState('')
  const [profileLastName, setProfileLastName] = useState('')
  const [profileAvatarPath, setProfileAvatarPath] = useState<string | null>(null)
  const [avatarSaving, setAvatarSaving] = useState(false)
  const [profileSaving, setProfileSaving] = useState(false)
  const [reputation, setReputation] = useState<Reputation>({ average: 0, count: 0 })
  const [reputationBySeller, setReputationBySeller] = useState<Record<string, Reputation>>({})
  const [reviewsBySeller, setReviewsBySeller] = useState<Record<string, SellerReview[]>>({})
  const [selectedSellerId, setSelectedSellerId] = useState<string | null>(null)
  const [interests, setInterests] = useState<ProductInterest[]>([])
  const [confirmedPurchaseIds, setConfirmedPurchaseIds] = useState<Set<string>>(new Set())
  const [reviewedProductIds, setReviewedProductIds] = useState<Set<string>>(new Set())
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [requestedQuantity, setRequestedQuantity] = useState('1')
  const [catalogLimit, setCatalogLimit] = useState(CATALOG_PAGE_SIZE)
  const [hasMoreProducts, setHasMoreProducts] = useState(false)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [category, setCategory] = useState('Libros')
  const [newImages, setNewImages] = useState<File[]>([])
  const [previewUrl, setPreviewUrl] = useState('')
  const [selectedImageIndex, setSelectedImageIndex] = useState(0)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editPrice, setEditPrice] = useState('')
  const [editQuantity, setEditQuantity] = useState('1')
  const [editCategory, setEditCategory] = useState('Libros')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearchTerm(searchTerm), 350)
    return () => window.clearTimeout(timer)
  }, [searchTerm])

  useEffect(() => {
    if (!newImages.length) {
      setPreviewUrl('')
      return
    }
    const url = URL.createObjectURL(newImages[0])
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [newImages])

  const loadProducts = useCallback(async () => {
    setLoading(true)
    let productsQuery = supabase
      .from('products')
      .select('id, seller_id, title, description, price_clp, category, status, image_path, quantity, created_at')
    const term = debouncedSearchTerm.trim().replace(/[(),]/g, ' ')
    const minimum = minPrice.trim() === '' ? null : Number(minPrice)
    const maximum = maxPrice.trim() === '' ? null : Number(maxPrice)
    if (term) productsQuery = productsQuery.or(`title.ilike.%${term}%,description.ilike.%${term}%`)
    if (filterCategory !== 'all') productsQuery = productsQuery.eq('category', filterCategory)
    if (minimum !== null && Number.isFinite(minimum)) productsQuery = productsQuery.gte('price_clp', minimum)
    if (maximum !== null && Number.isFinite(maximum)) productsQuery = productsQuery.lte('price_clp', maximum)
    if (filterUniversity !== 'all') {
      const { data: university } = await supabase.from('universities').select('id').eq('name', filterUniversity).maybeSingle()
      if (university) {
        const { data: universityProfiles } = await supabase.from('profiles').select('id').eq('university_id', university.id)
        const sellerIds = (universityProfiles ?? []).map((profile) => profile.id)
        productsQuery = sellerIds.length ? productsQuery.in('seller_id', sellerIds) : productsQuery.eq('seller_id', '00000000-0000-0000-0000-000000000000')
      }
    }
    const sortColumn = sortOrder === 'recent' ? 'created_at' : 'price_clp'
    const { data, error: fetchError } = await productsQuery
      .order(sortColumn, { ascending: sortOrder === 'price-asc' }).range(0, catalogLimit - 1)

    if (fetchError) setError(fetchError.message)
    else {
      const rows = data ?? []
      setHasMoreProducts(rows.length === catalogLimit)
      const { data: reviewRows } = await supabase.from('reviews').select('id, reviewed_user_id, reviewer_id, rating, comment, created_at').order('created_at', { ascending: false })
      const reviewMap = (reviewRows ?? []).reduce<Record<string, Reputation>>((map, review) => {
        const current = map[review.reviewed_user_id] ?? { average: 0, count: 0 }
        map[review.reviewed_user_id] = { average: current.average + review.rating, count: current.count + 1 }
        return map
      }, {})
      Object.values(reviewMap).forEach((value) => { value.average /= value.count })
      setReputationBySeller(reviewMap)
      const reviewsMap = (reviewRows ?? []).reduce<Record<string, SellerReview[]>>((map, review) => {
        ;(map[review.reviewed_user_id] ??= []).push(review as SellerReview)
        return map
      }, {})
      setReviewsBySeller(reviewsMap)
      const { data: imageRows, error: imagesError } = await supabase
        .from('product_images')
        .select('id, product_id, image_path, sort_order')
        .order('sort_order', { ascending: true })
      if (imagesError && imagesError.code !== '42P01') setError(imagesError.message)
      const byProduct = (imageRows ?? []).reduce<Record<string, { image_path: string }[]>>((map, image) => {
          ;(map[image.product_id] ??= []).push(image)
          return map
        }, {})
      setProducts(rows.map((product) => ({
        ...(product as Product),
        imagePaths: [product.image_path, ...(byProduct[product.id] ?? []).map((image) => image.image_path)]
          .filter((path): path is string => Boolean(path)),
      })))
    }
    const { data: currentUser } = await supabase.auth.getUser()
    if (currentUser.user) {
      const { data: interestRows, error: interestError } = await supabase
        .from('product_interests').select('id, product_id, buyer_id, status')
        .eq('seller_id', currentUser.user.id).order('created_at', { ascending: false })
      if (!interestError) setInterests((interestRows ?? []) as ProductInterest[])
      const [{ data: buyerInterests }, { data: ownReviews }] = await Promise.all([
        supabase.from('product_interests').select('product_id, status').eq('buyer_id', currentUser.user.id).eq('status', 'confirmed'),
        supabase.from('reviews').select('product_id').eq('reviewer_id', currentUser.user.id),
      ])
      setConfirmedPurchaseIds(new Set((buyerInterests ?? []).map((item) => item.product_id)))
      setReviewedProductIds(new Set((ownReviews ?? []).map((item) => item.product_id)))
    }
    setLoading(false)
  }, [catalogLimit, debouncedSearchTerm, filterCategory, filterUniversity, minPrice, maxPrice, sortOrder])

  useEffect(() => {
    void supabase.auth.getUser().then(async ({ data }) => {
      const id = data.user?.id ?? null
      setUserId(id)
      setUserEmail(data.user?.email ?? '')
      if (id) {
        const { data: profile } = await supabase.from('profiles').select('display_name, first_name, last_name, avatar_path').eq('id', id).maybeSingle()
        setProfileFirstName(profile?.first_name ?? '')
        setProfileLastName(profile?.last_name ?? '')
        setProfileAvatarPath(profile?.avatar_path ?? null)
        const { data: reviews } = await supabase.from('reviews').select('rating').eq('reviewed_user_id', id)
        if (reviews?.length) setReputation({
          average: reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length,
          count: reviews.length,
        })
      }
    })
    void loadProducts()

    // Unimos los perfiles con las universidades para mostrar la institución
    // del vendedor. Para el MVP esta consulta es simple; al crecer el catálogo
    // se sustituirá por una consulta paginada desde Supabase.
    async function loadUniversityLookup() {
      const [{ data: profiles, error: profilesError },
        { data: universityRows, error: universitiesError }] = await Promise.all([
        supabase.from('profiles').select('id, university_id, first_name, last_name, display_name, avatar_path'),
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
      setSellerProfiles(Object.fromEntries((profiles ?? []).map((profile) => [profile.id, profile as SellerProfile])))
    }
    void loadUniversityLookup()
  }, [loadProducts])

  function loadMoreProducts() {
    setCatalogLimit((current) => current + CATALOG_PAGE_SIZE)
  }

  async function saveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!userId) return
    setProfileSaving(true)
    setError('')
    setSuccess('')
    const firstName = profileFirstName.trim()
    const lastName = profileLastName.trim()
    const name = `${firstName} ${lastName}`.trim()
    if (!firstName || !lastName) {
      setError('Completa tu nombre y apellido para que otros estudiantes puedan reconocerte.')
      setProfileSaving(false)
      return
    }
    if (name.length > 80) {
      setError('El nombre completo no puede superar los 80 caracteres.')
      setProfileSaving(false)
      return
    }
    const { error: profileError } = await supabase.from('profiles').update({ first_name: firstName, last_name: lastName, display_name: name }).eq('id', userId)
    if (profileError) setError(profileError.message)
    else {
      setProfileFirstName(firstName)
      setProfileLastName(lastName)
      setSuccess('Perfil actualizado correctamente.')
    }
    setProfileSaving(false)
  }

  async function saveAvatar(file: File) {
    if (!userId) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('La foto debe ser JPG, PNG o WebP.'); return }
    if (file.size > MAX_IMAGE_SIZE) { setError('La foto debe pesar menos de 5 MB.'); return }
    setAvatarSaving(true); setError('')
    const extension = imageExtensions[file.type]
    const path = `${userId}/${crypto.randomUUID()}.${extension}`
    const { error: uploadError } = await supabase.storage.from('profile-avatars').upload(path, file, { contentType: file.type, upsert: false })
    if (uploadError) { setError(uploadError.message); setAvatarSaving(false); return }
    const { error: updateError } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId)
    if (updateError) { await supabase.storage.from('profile-avatars').remove([path]); setError(updateError.message) }
    else { if (profileAvatarPath) await supabase.storage.from('profile-avatars').remove([profileAvatarPath]); setProfileAvatarPath(path); setSuccess('Foto de perfil actualizada.') }
    setAvatarSaving(false)
  }

  function sellerName(sellerId: string): string {
    const profile = sellerProfiles[sellerId]
    return profile ? `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() || profile.display_name || 'Estudiante verificado' : 'Estudiante verificado'
  }

  function sellerInitials(sellerId: string): string {
    const profile = sellerProfiles[sellerId]
    return `${profile?.first_name?.[0] ?? ''}${profile?.last_name?.[0] ?? ''}`.toUpperCase() || 'U'
  }

  function formatDate(value: string): string {
    return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
  }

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
    const optimizedFile = await compressImage(file)
    const extension = imageExtensions[file.type]
    const path = `${sellerId}/${productId}/${crypto.randomUUID()}.${extension}`

    const { error: uploadError } = await supabase.storage
      .from('product-images')
      .upload(path, optimizedFile, { contentType: optimizedFile.type, upsert: false })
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
    const quantityNumber = Number(quantity)
    if (!Number.isSafeInteger(priceNumber) || priceNumber <= 0) {
      setError('Ingresa un precio válido en pesos chilenos.')
      return
    }
    if (!Number.isSafeInteger(quantityNumber) || quantityNumber <= 0) {
      setError('Ingresa una cantidad válida.')
      return
    }
    if (title.trim().length < 3 || title.trim().length > 100) {
      setError('El título debe tener entre 3 y 100 caracteres.')
      return
    }

    setSaving(true)
    try {
      newImages.forEach(validateImage)
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError || !authData.user) throw new Error('Inicia sesión para publicar.')

      const { data: product, error: insertError } = await supabase
        .from('products')
        .insert({
          title: title.trim(),
          description: description.trim(),
          price_clp: priceNumber,
          quantity: quantityNumber,
          category,
        })
        .select('id, seller_id')
        .single()
      if (insertError || !product) {
        throw new Error(insertError?.message ?? 'No se pudo crear el producto.')
      }

      let imageWarning: string | null = null
      if (newImages.length) {
        try {
          imageWarning = await uploadImage(product.id, product.seller_id, newImages[0])
          for (const [index, file] of newImages.slice(1).entries()) {
            const optimizedFile = await compressImage(file)
            const path = `${product.seller_id}/${product.id}/${crypto.randomUUID()}.${imageExtensions[file.type]}`
            const { error: uploadError } = await supabase.storage.from('product-images')
              .upload(path, optimizedFile, { contentType: optimizedFile.type, upsert: false })
            if (uploadError) throw new Error(uploadError.message)
            const { error: imageError } = await supabase.from('product_images').insert({
              product_id: product.id, seller_id: product.seller_id, image_path: path, sort_order: index + 1,
            })
            if (imageError) throw new Error(imageError.message)
          }
        } catch (photoError) {
          imageWarning = errorText(photoError)
        }
      }

      setTitle('')
      setDescription('')
      setPrice('')
      setQuantity('1')
      setCategory('Libros')
      setNewImages([])
      setCatalogTab('mine')
      setActivePage('catalog')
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
  async function contactSeller(product: Product, requested = 1) {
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

      const { error: interestError } = await supabase.from('product_interests').upsert({
        product_id: product.id,
        buyer_id: userId,
        seller_id: product.seller_id,
        requested_quantity: requested,
      }, { onConflict: 'product_id,buyer_id', ignoreDuplicates: true })
      if (interestError && interestError.code !== '42P01') throw new Error(interestError.message)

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
    setEditQuantity(String(product.quantity))
    setEditCategory(product.category)
  }

  async function saveEdit(e: FormEvent<HTMLFormElement>, product: Product) {
    e.preventDefault()
    if (product.seller_id !== userId) return

    const amount = Number(editPrice)
    const availableQuantity = Number(editQuantity)
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError('El precio debe ser un entero positivo.')
      return
    }
    if (editTitle.trim().length < 3 || editTitle.trim().length > 100) {
      setError('El título debe tener entre 3 y 100 caracteres.')
      return
    }
    if (!Number.isSafeInteger(availableQuantity) || availableQuantity <= 0) {
      setError('La cantidad debe ser un entero positivo.')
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
        quantity: availableQuantity,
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

  async function updateInterest(interest: ProductInterest, status: 'confirmed' | 'rejected') {
    if (!userId) return
    setBusyId(interest.id)
    setError('')
    const result = status === 'confirmed'
      ? await supabase.rpc('confirm_product_interest', { p_interest_id: interest.id })
      : await supabase.rpc('reject_product_interest', { p_interest_id: interest.id })
    const updateError = result.error
    if (updateError) setError(updateError.message)
    else {
      setInterests((current) => current.map((item) => item.id === interest.id ? { ...item, status } : item))
      await loadProducts()
      setSuccess(status === 'confirmed' ? 'Venta confirmada. El comprador ya podrá dejar una reseña.' : 'Interés rechazado.')
    }
    setBusyId(null)
  }

  async function submitReview(e: FormEvent<HTMLFormElement>, product: Product) {
    e.preventDefault()
    if (!userId || !confirmedPurchaseIds.has(product.id) || reviewedProductIds.has(product.id)) return
    setBusyId(product.id)
    setError('')
    const { error: reviewError } = await supabase.from('reviews').insert({
      product_id: product.id, reviewer_id: userId, reviewed_user_id: product.seller_id,
      rating: reviewRating, comment: reviewComment.trim(),
    })
    if (reviewError) setError(reviewError.message)
    else {
      setReviewedProductIds((current) => new Set(current).add(product.id))
      setReviewComment('')
      setReviewRating(5)
      setSuccess('Reseña publicada. ¡Gracias por ayudar a la comunidad!')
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

  async function addImages(product: Product, files: File[]) {
    if (product.seller_id !== userId || !userId || !files.length) return
    setBusyId(product.id)
    setError('')
    setSuccess('')
    try {
      files.forEach(validateImage)
      for (const [index, file] of files.entries()) {
        const optimizedFile = await compressImage(file)
        const path = `${userId}/${product.id}/${crypto.randomUUID()}.${imageExtensions[file.type]}`
        const { error: uploadError } = await supabase.storage.from('product-images')
          .upload(path, optimizedFile, { contentType: optimizedFile.type, upsert: false })
        if (uploadError) throw new Error(uploadError.message)
        const { error: imageError } = await supabase.from('product_images').insert({
          product_id: product.id, seller_id: userId, image_path: path,
          sort_order: product.imagePaths.length + index,
        })
        if (imageError) {
          await supabase.storage.from('product-images').remove([path])
          throw new Error(imageError.message)
        }
      }
      await loadProducts()
      setSuccess(`${files.length === 1 ? 'Foto agregada' : `${files.length} fotos agregadas`} a la publicación.`)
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

  const effectiveTheme = theme === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme

  return (
    <section className="ut-marketplace" data-theme={effectiveTheme}>
      <div className="ut-container">
        <header className="ut-nav" aria-label="Navegación del marketplace">
          <div className="ut-brand">
            <span className="ut-brand-icon" aria-hidden="true">U</span>
            <div className="ut-brand-copy"><strong>UniTrato</strong><small>Tu comunidad, tu mercado</small></div>
          </div>
          <nav className="ut-nav-links" aria-label="Secciones de UniTrato">
            <button type="button" className={activePage === 'catalog' && catalogTab === 'explore' ? 'ut-nav-active' : ''}
              onClick={() => { setCatalogTab('explore'); setActivePage('catalog') }}>Explorar</button>
            <button type="button" className={activePage === 'catalog' && catalogTab === 'mine' ? 'ut-nav-active' : ''}
              onClick={() => { setCatalogTab('mine'); setActivePage('catalog') }}>Mis publicaciones</button>
            <button type="button" className={activePage === 'profile' ? 'ut-nav-active' : ''}
              onClick={() => setActivePage('profile')}>Mi perfil</button>
          </nav>
          <button className="ut-btn ut-btn-primary ut-new-listing" type="button"
            onClick={() => setActivePage('publish')}>+ Publicar</button>
          <button className="ut-theme-button" type="button" onClick={onToggleTheme} aria-label="Cambiar tema">
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </header>

        <section className="ut-hero">
          <div className="ut-hero-content">
            <span className="ut-eyebrow"><span className="ut-dot" /> Hecho para estudiantes</span>
            <h2>Lo que necesitas, <em>más cerca de ti.</em></h2>
            <p>Compra y vende dentro de tu comunidad universitaria. Descubre oportunidades, revisa la universidad del vendedor y coordina por WhatsApp.</p>
            <div className="ut-hero-actions">
              <button type="button" className="ut-btn ut-btn-white"
                onClick={() => { setCatalogTab('explore'); setActivePage('catalog') }}>Explorar productos <span aria-hidden="true">↗</span></button>
              <button type="button" className="ut-btn ut-btn-outline-white"
                onClick={() => setActivePage('publish')}>Vender un producto</button>
            </div>
          </div>
          <div className="ut-hero-visual" aria-hidden="true">
            <div className="ut-hero-ring ut-ring-one" />
            <div className="ut-hero-ring ut-ring-two" />
            <div className="ut-float-card ut-float-a"><span>📚</span><strong>Apuntes y libros</strong><small>Entre estudiantes</small></div>
            <div className="ut-float-card ut-float-b"><span>📱</span><strong>Tecnología</strong><small>Encuentra oportunidades</small></div>
            <div className="ut-float-pill">✓ Correo universitario</div>
          </div>
        </section>

        <div className="ut-trust-strip" aria-label="Características de UniTrato">
          <span>✓ Acceso con correo institucional</span>
          <span>▧ Fotografías de productos</span>
          <span>◉ Contacto directo por WhatsApp</span>
        </div>

        {error && <div className="ut-alert ut-alert-error" role="alert"><span>{error}</span>
          {activePage === 'catalog' && <button type="button" className="ut-alert-action" onClick={() => void loadProducts()}>Reintentar</button>}
        </div>}
        {success && <div className="ut-alert ut-alert-success" role="status">{success}</div>}

        {activePage === 'settings' && (
          <div className="ut-content-block">
            <div className="ut-section-heading"><div><span className="ut-kicker">TU PERFIL</span>
              <h2>Mi contacto</h2><p>Decide si los compradores pueden comunicarse contigo mediante WhatsApp.</p></div></div>
            <WhatsAppSettings />
          </div>
        )}

        {activePage === 'profile' && (
          <div className="ut-content-block">
            <div className="ut-section-heading"><div><span className="ut-kicker">TU CUENTA</span>
              <h2>Mi perfil</h2><p>Personaliza cómo te ven otros estudiantes en UniTrato.</p></div></div>
            <form className="ut-panel ut-profile-panel" onSubmit={(e) => void saveProfile(e)}>
              <div className="ut-profile-avatar-wrap">
                {profileAvatarPath ? <img className="ut-profile-avatar-image" src={publicAvatarUrl(profileAvatarPath)} alt="Foto de perfil" /> : <div className="ut-profile-avatar" aria-hidden="true">{(profileFirstName || 'U').charAt(0).toUpperCase()}</div>}
                <label className="ut-avatar-upload"><span>{avatarSaving ? 'Subiendo...' : 'Cambiar foto'}</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={avatarSaving} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void saveAvatar(file) }} /></label>
              </div>
              <div className="ut-profile-fields">
                <div className="ut-field"><label htmlFor="ut-first-name">Nombre</label>
                  <input id="ut-first-name" required maxLength={40} placeholder="Ej. Benjamín" value={profileFirstName} onChange={(e) => setProfileFirstName(e.target.value)} /></div>
                <div className="ut-field"><label htmlFor="ut-last-name">Apellido</label>
                  <input id="ut-last-name" required maxLength={40} placeholder="Ej. Solís" value={profileLastName} onChange={(e) => setProfileLastName(e.target.value)} /></div>
                <div className="ut-profile-info"><span>Correo verificado</span><strong>{userEmail || 'Sesión verificada'}</strong></div>
                <div className="ut-profile-info"><span>Universidad</span><strong>{universityBySeller[userId ?? ''] ?? 'Universidad verificada'}</strong></div>
                <div className="ut-profile-info"><span>Reputación</span><strong>{reputation.count ? `★ ${reputation.average.toFixed(1)} · ${reputation.count} ${reputation.count === 1 ? 'reseña' : 'reseñas'}` : 'Aún sin reseñas'}</strong></div>
              </div>
              <button className="ut-btn ut-btn-primary" type="submit" disabled={profileSaving}>{profileSaving ? 'Guardando...' : 'Guardar cambios'}</button>
            </form>
            <div className="ut-profile-contact-section"><span className="ut-kicker">CONTACTO</span><h3>WhatsApp</h3><p>Configura tu teléfono aquí mismo para que los compradores puedan contactarte.</p><WhatsAppSettings /></div>
          </div>
        )}

        {activePage === 'publish' && (
          <div className="ut-content-block ut-publish-wrapper">
            <div className="ut-section-heading"><div><span className="ut-kicker">NUEVA PUBLICACIÓN</span>
              <h2>Publica algo increíble</h2><p>Agrega los detalles necesarios para que otros estudiantes encuentren tu producto.</p></div>
              <button type="button" className="ut-btn ut-btn-light" onClick={() => setActivePage('catalog')}>← Volver al catálogo</button>
            </div>
            <form onSubmit={publishProduct} className="ut-panel ut-publish-form">
              <div className="ut-form-grid">
                <div className="ut-field ut-field-full"><label htmlFor="ut-title">Nombre del producto</label>
                  <input id="ut-title" required minLength={3} maxLength={100} placeholder="Ej. iPhone 15, libro de cálculo..."
                    value={title} onChange={(e) => setTitle(e.target.value)} /></div>
                <div className="ut-field ut-field-full"><label htmlFor="ut-description">Descripción</label>
                  <textarea id="ut-description" rows={4} maxLength={2000} placeholder="Estado, detalles y lo que incluye..."
                    value={description} onChange={(e) => setDescription(e.target.value)} /></div>
                <div className="ut-field"><label htmlFor="ut-price">Precio (CLP)</label>
                  <input id="ut-price" required type="number" min={1} step={1} placeholder="150000"
                    value={price} onChange={(e) => setPrice(e.target.value)} /></div>
                <div className="ut-field"><label htmlFor="ut-quantity">Cantidad disponible</label>
                  <input id="ut-quantity" required type="number" min={1} step={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
                <div className="ut-field"><label htmlFor="ut-category">Categoría</label>
                  <select id="ut-category" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {categories.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select></div>
                  <div className="ut-field ut-field-full"><label htmlFor="ut-image">Fotografías (opcional, hasta 5 MB cada una)</label>
                  <input id="ut-image" type="file" multiple accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setNewImages(Array.from(e.target.files ?? []))} />
                  {newImages.length > 0 && <small className="ut-file-hint">{newImages.length} {newImages.length === 1 ? 'fotografía seleccionada' : 'fotografías seleccionadas'}</small>}
                  {previewUrl && <img className="ut-image-preview" src={previewUrl} alt="Vista previa del producto" />}</div>
              </div>
              <div className="ut-form-footer"><span>Tu publicación se asociará a tu cuenta universitaria.</span>
                <button className="ut-btn ut-btn-primary" type="submit" disabled={saving}>{saving ? 'Publicando...' : 'Publicar producto →'}</button></div>
            </form>
          </div>
        )}

        {activePage === 'catalog' && (
          <main id="ut-catalog" className="ut-content-block">
            <div className="ut-section-heading ut-catalog-heading">
              <div><span className="ut-kicker">MARKETPLACE UNIVERSITARIO</span>
                <h2>{catalogTab === 'explore' ? 'Explora el catálogo' : 'Mis publicaciones'}</h2>
                <p>{catalogTab === 'explore' ? 'Encuentra eso que buscas dentro de tu comunidad.' : 'Gestiona tus productos, precios y fotografías.'}</p></div>
              <button type="button" className="ut-btn ut-btn-primary ut-desktop-publish"
                onClick={() => setActivePage('publish')}>+ Nueva publicación</button>
            </div>

            <div className="ut-catalog-layout">
              <aside className="ut-panel ut-filters" aria-label="Filtros de productos">
                <div className="ut-filters-head"><h3>Filtros</h3><span aria-hidden="true">☷</span></div>
                <div className="ut-field"><label htmlFor="ut-search">Buscar</label>
                  <input id="ut-search" type="search" placeholder="¿Qué estás buscando?"
                    value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} /></div>
                <div className="ut-field"><label htmlFor="ut-filter-category">Categoría</label>
                  <select id="ut-filter-category" value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}>
                    <option value="all">Todas las categorías</option>
                    {categories.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select></div>
                <div className="ut-field"><label htmlFor="ut-filter-university">Universidad</label>
                  <select id="ut-filter-university" value={filterUniversity}
                    onChange={(e) => setFilterUniversity(e.target.value)}>
                    <option value="all">Todas las universidades</option>
                    {universities.map((university) => <option key={university.id} value={university.name}>{university.name}</option>)}
                  </select></div>
                <div className="ut-field"><label>Rango de precio</label>
                  <div className="ut-range"><input aria-label="Precio mínimo" type="number" min={0} step={1} placeholder="Mínimo"
                      value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
                    <input aria-label="Precio máximo" type="number" min={0} step={1} placeholder="Máximo"
                      value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} /></div></div>
                <button type="button" className="ut-clear" onClick={() => {
                  setSearchTerm(''); setFilterCategory('all'); setFilterUniversity('all'); setMinPrice(''); setMaxPrice(''); setSortOrder('recent')
                }}>Limpiar filtros ↺</button>
              </aside>

              <section className="ut-results" aria-label="Resultados del catálogo">
                <div className="ut-results-toolbar">
                  <div className="ut-segmented" role="group" aria-label="Tipo de publicaciones">
                    <button type="button" aria-pressed={catalogTab === 'explore'}
                      onClick={() => setCatalogTab('explore')}>Explorar</button>
                    <button type="button" aria-pressed={catalogTab === 'mine'}
                      onClick={() => setCatalogTab('mine')}>Mis publicaciones</button>
                  </div>
                  <div className="ut-sort"><label htmlFor="ut-sort-order">Ordenar:</label>
                    <select id="ut-sort-order" value={sortOrder} onChange={(e) => setSortOrder(e.target.value as SortOrder)}>
                      <option value="recent">Más recientes</option><option value="price-asc">Menor precio</option>
                      <option value="price-desc">Mayor precio</option>
                    </select></div>
                </div>
                <p className="ut-result-count" aria-live="polite">{loading ? 'Cargando productos...' : `${visibleProducts.length} ${visibleProducts.length === 1 ? 'producto encontrado' : 'productos encontrados'}`}</p>
                {!loading && visibleProducts.length === 0 && (
                  <div className="ut-empty"><span aria-hidden="true">⌕</span><h3>No encontramos productos</h3>
                    <p>Prueba ajustando los filtros o publica el primero.</p>
                    <button type="button" className="ut-btn ut-btn-primary" onClick={() => setActivePage('publish')}>Publicar producto</button>
                  </div>
                )}

                {loading ? (
                  <div className="ut-products-grid" aria-label="Cargando productos" aria-busy="true">
                    {[1, 2, 3].map((item) => <div className="ut-product-skeleton" key={item}><div /><span /><span /><span /></div>)}
                  </div>
                ) : <div className="ut-products-grid">
                  {visibleProducts.map((product) => {
                    const mine = product.seller_id === userId
                    const busy = busyId === product.id
                    return (
                      <article key={product.id} className="ut-product-card">
                        <div className="ut-product-media ut-product-clickable" role="button" tabIndex={0}
                          onClick={() => { setSelectedImageIndex(0); setSelectedProduct(product) }}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setSelectedImageIndex(0); setSelectedProduct(product) } }}
                          aria-label={`Ver detalles de ${product.title}`}>
                          {product.imagePaths[0]
                            ? <img src={publicImageUrl(product.imagePaths[0])} alt={product.title} loading="lazy" />
                            : <div className="ut-product-placeholder" aria-label="Producto sin fotografía"><span aria-hidden="true">▧</span><small>Sin fotografía</small></div>}
                          <span className={`ut-product-status ${product.status === 'sold' ? 'ut-status-sold' : product.status === 'hidden' ? 'ut-status-hidden' : ''}`}>
                            {product.status === 'sold' ? 'Vendido' : product.status === 'hidden' ? 'Oculto' : 'Disponible'}
                          </span>
                        </div>
                        <div className="ut-product-body">
                          <span className="ut-product-category">{product.category}</span>
                          <h3><button type="button" className="ut-product-title-button" onClick={() => { setSelectedImageIndex(0); setSelectedProduct(product) }}>{product.title}</button></h3>
                          <strong className="ut-product-price">${product.price_clp.toLocaleString('es-CL')}</strong>
                          <span className="ut-product-quantity">{product.quantity > 1 ? `${product.quantity} unidades disponibles` : '1 unidad disponible'}</span>
                          {reputationBySeller[product.seller_id] && <span className="ut-product-reputation">★ {reputationBySeller[product.seller_id].average.toFixed(1)} ({reputationBySeller[product.seller_id].count})</span>}
                          <p className="ut-product-description">{product.description || 'Sin descripción adicional.'}</p>
                          <div className="ut-university"><span aria-hidden="true">◈</span> {universityBySeller[product.seller_id] ?? 'Universidad no disponible'}</div>
                          <button type="button" className="ut-seller ut-seller-button" onClick={() => setSelectedSellerId(product.seller_id)}><span aria-hidden="true">♙</span> Publicado por {sellerName(product.seller_id)}</button>
                          <span className="ut-product-date">Publicado el {formatDate(product.created_at)}</span>
                          {!mine && product.status === 'available' && (
                            <button type="button" className="ut-btn ut-whatsapp" disabled={contactingId === product.id}
                              onClick={() => void contactSeller(product)}>
                              {contactingId === product.id ? 'Preparando WhatsApp...' : '◉ Contactar por WhatsApp ↗'}
                            </button>
                          )}
                          {mine && <details className="ut-owner-controls">
                            <summary className="ut-owner-toggle">
                              <span>⚙ Administrar publicación</span>
                              <span className="ut-owner-chevron" aria-hidden="true">⌄</span>
                            </summary>
                            <div className="ut-owner-panel">
                              <button className="ut-btn ut-btn-light ut-action-full" type="button" disabled={busy}
                                onClick={() => editingId === product.id ? setEditingId(null) : beginEdit(product)}>
                                {editingId === product.id ? 'Cancelar edición' : '✎ Editar datos'}</button>
                              {editingId === product.id && (
                                <form className="ut-edit-form" onSubmit={(e) => void saveEdit(e, product)}>
                                  <label>Título<input required minLength={3} maxLength={100} value={editTitle}
                                    onChange={(e) => setEditTitle(e.target.value)} /></label>
                                  <label>Descripción<textarea maxLength={2000} rows={3} value={editDescription}
                                    onChange={(e) => setEditDescription(e.target.value)} /></label>
                                  <label>Precio (CLP)<input required type="number" min={1} step={1} value={editPrice}
                                    onChange={(e) => setEditPrice(e.target.value)} /></label>
                                  <label>Cantidad disponible<input required type="number" min={1} step={1} value={editQuantity}
                                    onChange={(e) => setEditQuantity(e.target.value)} /></label>
                                  <label>Categoría<select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                                    {categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
                                  <button className="ut-btn ut-btn-primary" type="submit" disabled={busy}>{busy ? 'Guardando...' : 'Guardar cambios'}</button>
                                </form>
                              )}
                              {interests.filter((interest) => interest.product_id === product.id && interest.status === 'pending').length > 0 && <div className="ut-interest-panel">
                                <strong>Interesados pendientes</strong>
                                {interests.filter((interest) => interest.product_id === product.id && interest.status === 'pending').map((interest) => <div className="ut-interest-row" key={interest.id}>
                                  <span>Un estudiante quiere comprar este producto.</span>
                                  <div><button type="button" className="ut-btn ut-btn-primary" disabled={busy} onClick={() => void updateInterest(interest, 'confirmed')}>Confirmar venta</button>
                                    <button type="button" className="ut-btn ut-btn-light" disabled={busy} onClick={() => void updateInterest(interest, 'rejected')}>Rechazar</button></div>
                                </div>)}
                              </div>}
                              <label className="ut-photo-change" aria-label={product.image_path ? 'Cambiar fotografía principal' : 'Agregar fotografía principal'}>
                                <span>▣ {product.image_path ? 'Cambiar foto principal' : 'Agregar foto principal'}</span>
                                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
                                  onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void changeImage(product, file) }} />
                              </label>
                              <label className="ut-photo-change" aria-label="Agregar más fotografías">
                                <span>＋ Agregar más fotos</span>
                                <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy}
                                  onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) void addImages(product, files) }} />
                              </label>
                              <div className="ut-owner-actions">
                                <button className="ut-btn ut-btn-light" type="button" disabled={busy} onClick={() => void toggleSold(product)}>
                                  {product.status === 'available' ? 'Marcar vendido' : 'Volver a publicar'}</button>
                                <button className="ut-btn ut-btn-danger" type="button" disabled={busy} onClick={() => void deleteProduct(product)}>Eliminar</button>
                              </div>
                              {busy && <p className="ut-result-count">Procesando...</p>}
                            </div>
                          </details>}
                        </div>
                      </article>
                    )
                  })}
                </div>}
                {!loading && hasMoreProducts && <div className="ut-load-more"><button type="button" className="ut-btn ut-btn-light" onClick={loadMoreProducts}>Cargar más productos</button></div>}
              </section>
            </div>
          </main>
        )}
        {selectedProduct && (
          <div className="ut-product-modal-backdrop" role="presentation" onClick={() => setSelectedProduct(null)}>
            <section className="ut-product-modal" role="dialog" aria-modal="true" aria-labelledby="ut-product-modal-title"
              onClick={(e) => e.stopPropagation()}>
              <button type="button" className="ut-product-modal-close" aria-label="Cerrar detalles"
                onClick={() => setSelectedProduct(null)}>×</button>
              <div className="ut-product-modal-image">
                {selectedProduct.imagePaths[selectedImageIndex]
                  ? <img src={publicImageUrl(selectedProduct.imagePaths[selectedImageIndex])} alt={selectedProduct.title} />
                  : <div className="ut-product-placeholder"><span aria-hidden="true">▧</span><small>Sin fotografía</small></div>}
                {selectedProduct.imagePaths.length > 1 && <div className="ut-product-thumbnails" aria-label="Galería de fotografías">
                  {selectedProduct.imagePaths.map((path, index) => <button type="button" key={path} className={index === selectedImageIndex ? 'is-selected' : ''}
                    onClick={() => setSelectedImageIndex(index)}><img src={publicImageUrl(path)} alt={`Fotografía ${index + 1}`} /></button>)}
                </div>}
              </div>
              <div className="ut-product-modal-content">
                <span className="ut-product-category">{selectedProduct.category}</span>
                <h2 id="ut-product-modal-title">{selectedProduct.title}</h2>
                <strong className="ut-product-modal-price">${selectedProduct.price_clp.toLocaleString('es-CL')}</strong>
                <p className="ut-product-modal-description">{selectedProduct.description || 'El vendedor no agregó una descripción adicional.'}</p>
                <div className="ut-product-modal-university"><span aria-hidden="true">◈</span>
                  {universityBySeller[selectedProduct.seller_id] ?? 'Universidad no disponible'}</div>
                <button type="button" className="ut-product-modal-seller ut-seller-button" onClick={() => setSelectedSellerId(selectedProduct.seller_id)}>Publicado por <strong>{sellerName(selectedProduct.seller_id)}</strong> · Ver perfil</button>
                <span className="ut-product-date">Publicado el {formatDate(selectedProduct.created_at)}</span>
                <section className="ut-product-reviews" aria-labelledby="ut-product-reviews-title">
                  <div className="ut-product-reviews-heading">
                    <h3 id="ut-product-reviews-title">Reseñas del vendedor</h3>
                    <span className="ut-product-review-summary">
                      {reputationBySeller[selectedProduct.seller_id]
                        ? <>★ {reputationBySeller[selectedProduct.seller_id].average.toFixed(1)} · {reviewsBySeller[selectedProduct.seller_id]?.length ?? 0} {(reviewsBySeller[selectedProduct.seller_id]?.length ?? 0) === 1 ? 'reseña' : 'reseñas'}</>
                        : 'Todavía no tiene reseñas'}
                    </span>
                  </div>
                  {(reviewsBySeller[selectedProduct.seller_id] ?? []).length > 0 && <div className="ut-product-review-list">
                    {reviewsBySeller[selectedProduct.seller_id].slice(0, 3).map((review) => <article className="ut-product-review" key={review.id}>
                      <div className="ut-review-author">
                        {sellerProfiles[review.reviewer_id]?.avatar_path ? <img src={publicAvatarUrl(sellerProfiles[review.reviewer_id].avatar_path!)} alt="" /> : <span>{sellerInitials(review.reviewer_id)}</span>}
                        <strong>{sellerName(review.reviewer_id)}</strong>
                        <time dateTime={review.created_at}>{formatDate(review.created_at)}</time>
                      </div>
                      <div className="ut-review-rating" aria-label={`${review.rating} de 5 estrellas`}>{'★'.repeat(review.rating)}<span>{'★'.repeat(5 - review.rating)}</span></div>
                      {review.comment && <p>{review.comment}</p>}
                    </article>)}
                    {(reviewsBySeller[selectedProduct.seller_id]?.length ?? 0) > 3 && <button type="button" className="ut-see-all-reviews" onClick={() => setSelectedSellerId(selectedProduct.seller_id)}>Ver todas las reseñas en el perfil →</button>}
                  </div>}
                </section>
                {selectedProduct.seller_id !== userId && selectedProduct.status === 'available' && (
                  <div className="ut-contact-quantity"><label htmlFor="ut-requested-quantity">Cantidad a solicitar</label><input id="ut-requested-quantity" type="number" min={1} max={selectedProduct.quantity} value={requestedQuantity} onChange={(e) => setRequestedQuantity(e.target.value)} />
                  <button type="button" className="ut-btn ut-whatsapp" disabled={contactingId === selectedProduct.id || Number(requestedQuantity) > selectedProduct.quantity || Number(requestedQuantity) < 1}
                    onClick={() => void contactSeller(selectedProduct, Number(requestedQuantity))}>
                    {contactingId === selectedProduct.id ? 'Preparando WhatsApp...' : '◉ Contactar por WhatsApp ↗'}
                  </button></div>
                )}
                {selectedProduct.seller_id !== userId && confirmedPurchaseIds.has(selectedProduct.id) && !reviewedProductIds.has(selectedProduct.id) && <form className="ut-review-form" onSubmit={(e) => void submitReview(e, selectedProduct)}>
                  <strong>¿Cómo fue tu compra?</strong>
                  <div className="ut-review-stars" aria-label="Calificación">
                    {[1, 2, 3, 4, 5].map((value) => <button type="button" key={value} className={value <= reviewRating ? 'is-active' : ''} aria-label={`${value} estrellas`} onClick={() => setReviewRating(value)}>★</button>)}
                  </div>
                  <textarea maxLength={500} rows={3} placeholder="Cuéntale a otros estudiantes cómo fue..." value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} />
                  <button className="ut-btn ut-btn-primary" type="submit" disabled={busyId === selectedProduct.id}>Publicar reseña</button>
                </form>}
                {reviewedProductIds.has(selectedProduct.id) && <p className="ut-review-done">✓ Ya dejaste una reseña para esta compra.</p>}
              </div>
            </section>
          </div>
        )}
        {selectedSellerId && (
          <div className="ut-product-modal-backdrop" role="presentation" onClick={() => setSelectedSellerId(null)}>
            <section className="ut-seller-modal" role="dialog" aria-modal="true" aria-labelledby="ut-seller-modal-title" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="ut-product-modal-close" aria-label="Cerrar perfil" onClick={() => setSelectedSellerId(null)}>×</button>
              <div className="ut-seller-hero">
                {sellerProfiles[selectedSellerId]?.avatar_path ? <img className="ut-seller-avatar" src={publicAvatarUrl(sellerProfiles[selectedSellerId].avatar_path!)} alt={`Foto de ${sellerName(selectedSellerId)}`} /> : <div className="ut-seller-avatar ut-seller-avatar-fallback">{sellerInitials(selectedSellerId)}</div>}
                <div><span className="ut-kicker">VENDEDOR</span><h2 id="ut-seller-modal-title">{sellerName(selectedSellerId)}</h2><p>{universityBySeller[selectedSellerId] ?? 'Universidad verificada'}</p></div>
              </div>
              <div className="ut-seller-rating"><strong>★ {reputationBySeller[selectedSellerId]?.average.toFixed(1) ?? '—'}</strong><span>{reviewsBySeller[selectedSellerId]?.length ?? 0} {(reviewsBySeller[selectedSellerId]?.length ?? 0) === 1 ? 'reseña' : 'reseñas'}</span></div>
              <h3>Reseñas de otros estudiantes</h3>
              {(reviewsBySeller[selectedSellerId] ?? []).length === 0 ? <p className="ut-empty-review">Este vendedor todavía no tiene reseñas.</p> : <div className="ut-seller-reviews">{reviewsBySeller[selectedSellerId].map((review) => <article className="ut-seller-review" key={review.id}>
                <div className="ut-review-author">{sellerProfiles[review.reviewer_id]?.avatar_path ? <img src={publicAvatarUrl(sellerProfiles[review.reviewer_id].avatar_path!)} alt="" /> : <span>{sellerInitials(review.reviewer_id)}</span>}<strong>{sellerName(review.reviewer_id)}</strong><time dateTime={review.created_at}>{formatDate(review.created_at)}</time></div>
                <div className="ut-review-rating" aria-label={`${review.rating} de 5 estrellas`}>{'★'.repeat(review.rating)}<span>{'★'.repeat(5 - review.rating)}</span></div>
                {review.comment && <p>{review.comment}</p>}
              </article>)}</div>}
            </section>
          </div>
        )}
        <footer className="ut-footer"><strong>UniTrato</strong><span>Compraventa entre estudiantes universitarios.</span><small>Coordina siempre en lugares seguros y revisa el producto antes de pagar.</small></footer>
      </div>
    </section>
  )
}
