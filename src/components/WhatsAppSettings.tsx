import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'

// Formatos aceptados: 9 1234 5678, +56 9 1234 5678 o 56912345678.
function normalizeChileanMobile(value: string): string | null {
  const digits = value.replace(/\D/g, '')
  if (/^9\d{8}$/.test(digits)) return `56${digits}`
  if (/^569\d{8}$/.test(digits)) return digits
  return null
}

export default function WhatsAppSettings() {
  const [phone, setPhone] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    async function loadContact() {
      const { data: auth, error: authError } = await supabase.auth.getUser()
      if (!active) return
      if (authError || !auth.user) {
        setError('Inicia sesión para configurar WhatsApp.')
        setLoading(false)
        return
      }

      const { data, error: loadError } = await supabase
        .from('seller_contacts')
        .select('whatsapp_number, enabled')
        .eq('user_id', auth.user.id)
        .maybeSingle()

      if (!active) return
      if (loadError) setError(loadError.message)
      else if (data) {
        setPhone(data.whatsapp_number ?? '')
        setEnabled(data.enabled)
      }
      setLoading(false)
    }

    void loadContact()
    return () => { active = false }
  }, [])

  async function saveContact(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setMessage('')

    const number = phone.trim() ? normalizeChileanMobile(phone) : null
    if (phone.trim() && !number) {
      setError('Ingresa un celular chileno válido: +56 9 1234 5678.')
      return
    }
    if (enabled && !number) {
      setError('Para activar WhatsApp, primero ingresa tu número.')
      return
    }

    setSaving(true)
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser()
      if (authError || !auth.user) throw new Error('Sesión no válida.')

      const { error: saveError } = await supabase
        .from('seller_contacts')
        .upsert({
          user_id: auth.user.id,
          whatsapp_number: number,
          enabled,
        }, { onConflict: 'user_id' })

      if (saveError) throw new Error(saveError.message)
      setPhone(number ?? '')
      setMessage(enabled
        ? 'WhatsApp activado para tus productos disponibles.'
        : 'Configuración guardada. WhatsApp desactivado.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el contacto.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section style={{ border: '1px solid #555', padding: 16, borderRadius: 12, marginBottom: 28 }}>
      <h2>Contacto de vendedor por WhatsApp</h2>
      <p style={{ fontSize: 14 }}>
        Opcional. Solo compradores con sesión iniciada podrán abrir WhatsApp
        desde tus publicaciones disponibles. Al hacerlo, podrán conocer tu número.
        No es una cuenta verificada por UniTrato.
      </p>

      {loading ? <p>Cargando contacto...</p> : (
        <form onSubmit={(e) => void saveContact(e)} style={{ display: 'grid', gap: 12 }}>
          <label htmlFor="seller-whatsapp">Tu celular chileno</label>
          <input
            id="seller-whatsapp"
            type="tel"
            autoComplete="tel"
            placeholder="+56 9 1234 5678"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>
              Autorizo que compradores universitarios autenticados obtengan mi número
              al presionar «Contactar por WhatsApp» en mis publicaciones disponibles.
            </span>
          </label>
          <button type="submit" disabled={saving}>
            {saving ? 'Guardando...' : 'Guardar contacto'}
          </button>
        </form>
      )}
      {message && <p role="status" style={{ color: '#4ade80' }}>{message}</p>}
      {error && <p role="alert" style={{ color: '#f87171' }}>{error}</p>}
    </section>
  )
}
