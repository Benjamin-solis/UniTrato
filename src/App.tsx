
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from './lib/supabase'
import Products from './components/Products'

type Step = 'email' | 'code' | 'signed-in'

const allowedDomains = [
  'miuandes.cl',
  'estudiante.uc.cl',
  'alumnos.uai.cl',
]

function App() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<Step>('email')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [university, setUniversity] = useState('')

  // Detectar si el usuario tiene una sesión activa
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setEmail(session.user.email ?? '')
        setStep('signed-in')
      } else {
        setStep('email')
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  // Obtener la universidad asociada al estudiante
  useEffect(() => {
    let cancelled = false

    async function loadProfile() {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (cancelled) return

      if (userError || !user) {
        setMessage('No se pudo identificar al usuario.')
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('university_id')
        .eq('id', user.id)
        .single()

      if (cancelled) return

      if (profileError || !profile) {
        setMessage('No se pudo cargar el perfil.')
        return
      }

      const { data: universityData, error: universityError } =
        await supabase
          .from('universities')
          .select('name')
          .eq('id', profile.university_id)
          .single()

      if (cancelled) return

      if (universityError || !universityData) {
        setMessage('No se pudo cargar la universidad.')
        return
      }

      setUniversity(universityData.name)
    }

    if (step === 'signed-in') {
      loadProfile()
    } else {
      setUniversity('')
    }

    return () => {
      cancelled = true
    }
  }, [step])

  // Enviar código de verificación al correo
  async function sendCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage('')

    const normalizedEmail = email.trim().toLowerCase()
    const domain = normalizedEmail.split('@')[1]

    if (!allowedDomains.includes(domain ?? '')) {
      setMessage('Debes usar un correo universitario autorizado.')
      return
    }

    setLoading(true)

    const { error } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
    })

    setLoading(false)

    if (error) {
      setMessage(error.message)
      return
    }

    setEmail(normalizedEmail)
    setStep('code')
    setMessage('Revisa tu correo e ingresa el código recibido.')
  }

  // Verificar código OTP de seis dígitos
  async function verifyCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage('')

    if (!/^\d{6}$/.test(code)) {
      setMessage('Ingresa un código de seis dígitos.')
      return
    }

    setLoading(true)

    const { error } = await supabase.auth.verifyOtp({
      email,
      token: code,
      type: 'email',
    })

    setLoading(false)

    if (error) {
      setMessage(error.message)
      return
    }

    setStep('signed-in')
    setMessage('¡Correo verificado correctamente!')
  }

  // Cerrar sesión
  async function signOut() {
    const { error } = await supabase.auth.signOut()

    if (error) {
      setMessage(error.message)
      return
    }

    setCode('')
    setUniversity('')
    setMessage('')
    setStep('email')
  }

  return (
    <main className={step === 'signed-in' ? 'app-shell app-shell-marketplace' : 'app-shell app-shell-auth'}>
      {step !== 'signed-in' && (
        <header className="auth-branding">
          <div className="auth-brand-mark">U</div>
          <div>
            <h1>UniTrato</h1>
            <p>Compraventa verificada entre estudiantes</p>
          </div>
        </header>
      )}

      {/* Pantalla de ingreso de correo */}
      {step === 'email' && (
        <form onSubmit={sendCode}>
          <h2>Iniciar sesión</h2>
          <p>Ingresa tu correo institucional.</p>

          <input
            type="email"
            required
            placeholder="nombre@miuandes.cl"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{
              padding: 12,
              width: '100%',
              boxSizing: 'border-box',
            }}
          />

          <button disabled={loading} type="submit">
            {loading ? 'Enviando...' : 'Enviar código'}
          </button>
        </form>
      )}

      {/* Pantalla de verificación OTP */}
      {step === 'code' && (
        <form onSubmit={verifyCode}>
          <h2>Verifica tu correo</h2>
          <p>Enviamos un código a {email}</p>

          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            required
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            style={{
              padding: 12,
              width: '100%',
              boxSizing: 'border-box',
            }}
          />

          <button disabled={loading} type="submit">
            {loading ? 'Verificando...' : 'Verificar código'}
          </button>

          <button
            type="button"
            onClick={() => setStep('email')}
          >
            Cambiar correo
          </button>
        </form>
      )}

      {/* Pantalla de usuario autenticado */}
      {step === 'signed-in' && (
        <section className="app-authenticated">
          <div className="ut-session-bar">
            <div className="ut-session-identity">
              <span className="ut-session-check" aria-hidden="true">✓</span>
              <div>
                <strong>{university || 'Universidad verificada'}</strong>
                <span>{email}</span>
              </div>
            </div>
            <button className="ut-session-signout" type="button" onClick={signOut}>
              Cerrar sesión
            </button>
          </div>
          <Products />
        </section>
      )}

      {/* Mensajes de éxito y error */}
      {message && step !== 'signed-in' && <p role="status">{message}</p>}
    </main>
  )
}

export default App
