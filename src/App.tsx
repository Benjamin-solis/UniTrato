
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from './lib/supabase'
import Products from './components/Products'

type Step = 'email' | 'code' | 'signed-in'
type Theme = 'light' | 'dark' | 'system'
interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const allowedDomains = [
  'miuandes.cl',
  'estudiante.uc.cl',
  'uc.cl',
  'alumni.uc.cl',
  'alumnos.uai.cl',
]

function readableAuthError(error: { message?: unknown; code?: unknown; status?: unknown }) {
  const rawMessage = typeof error.message === 'string' ? error.message.trim() : ''
  const code = typeof error.code === 'string' ? error.code : ''

  if (rawMessage && rawMessage !== '{}') return rawMessage

  if (code === 'unexpected_failure' || error.status === 500) {
    return 'No pudimos enviar el código en este momento. El servicio de correo está rechazando el envío. Inténtalo nuevamente en un minuto.'
  }

  return 'No pudimos enviar el código. Revisa el correo e inténtalo nuevamente.'
}

function isExternalEmail(value: string): boolean {
  return /^[^\s@]+@gmail\.com$/i.test(value.trim())
}

function App() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [showInstall, setShowInstall] = useState(false)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<Step>('email')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [university, setUniversity] = useState('')
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('unitrato-theme') as Theme) || 'system')

  useEffect(() => {
    const splash = document.getElementById('splash')
    window.setTimeout(() => splash?.classList.add('is-hidden'), 450)
    const onPrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event as BeforeInstallPromptEvent); setShowInstall(true) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  async function installApp() {
    if (!installPrompt) return
    await installPrompt.prompt()
    setShowInstall(false)
    setInstallPrompt(null)
  }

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

      if (!profile.university_id || isExternalEmail(user.email ?? '')) {
        setUniversity('Usuario externo')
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

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('unitrato-theme', theme)
  }, [theme])

  function toggleTheme() {
    setTheme((current) => current === 'dark' ? 'light' : 'dark')
  }

  // Enviar código de verificación al correo
  async function sendCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage('')

    const normalizedEmail = email.trim().toLowerCase()
    const domain = normalizedEmail.split('@').pop() ?? ''

    if (!allowedDomains.includes(domain) && !isExternalEmail(normalizedEmail)) {
      setMessage('Usa un correo universitario admitido o una cuenta Gmail para registrarte como externo.')
      return
    }

    setLoading(true)

    const { error } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
    })

    setLoading(false)

    if (error) {
      setMessage(readableAuthError(error))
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
      {showInstall && step === 'signed-in' && <div className="install-banner"><span><strong>Instala UniTrato</strong><small>Accede más rápido desde tu pantalla de inicio.</small></span><button type="button" onClick={() => void installApp()}>Instalar</button><button type="button" aria-label="Cerrar" onClick={() => setShowInstall(false)}>×</button></div>}
      {step !== 'signed-in' && (
        <header className="auth-branding">
          <div className="auth-brand-mark">U</div>
          <div>
            <h1>UniTrato</h1>
            <p>Compraventa verificada entre estudiantes</p>
          </div>
          <button className="theme-toggle" type="button" onClick={toggleTheme} aria-label="Cambiar tema">
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </header>
      )}

      {/* Pantalla de ingreso de correo */}
      {step === 'email' && (
        <form className="auth-card" onSubmit={sendCode}>
          <span className="auth-card-kicker">ACCESO SEGURO</span>
          <h2>Bienvenido a tu comunidad</h2>
          <p className="auth-card-description">Compra y vende con estudiantes verificados de tu universidad.</p>

          <label className="auth-field-label" htmlFor="institutional-email">Correo de acceso</label>
          <input id="institutional-email" className="auth-input" type="email" required
            placeholder="nombre@miuandes.cl o usuario@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="auth-remember"><input type="checkbox" defaultChecked /> Mantener mi sesión iniciada en este dispositivo</label>

          <button className="auth-submit" disabled={loading} type="submit">
            {loading ? 'Enviando...' : 'Enviar código'}
          </button>
          <p className="auth-card-note"><span aria-hidden="true">✓</span> Verificamos tu correo. Gmail se identifica como usuario externo.</p>
        </form>
      )}

      {/* Pantalla de verificación OTP */}
      {step === 'code' && (
        <form className="auth-card" onSubmit={verifyCode}>
          <span className="auth-card-kicker">CASI LISTO</span>
          <h2>Confirma tu correo</h2>
          <p className="auth-card-description">Enviamos un código de seis dígitos a <strong>{email}</strong>.</p>

          <label className="auth-field-label" htmlFor="verification-code">Código de verificación</label>
          <input id="verification-code" className="auth-input auth-code-input" type="text" inputMode="numeric"
            maxLength={6} required placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} />

          <button className="auth-submit" disabled={loading} type="submit">
            {loading ? 'Verificando...' : 'Verificar código'}
          </button>

          <button className="auth-secondary-action" type="button" onClick={() => setStep('email')}>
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
          <Products theme={theme} onToggleTheme={toggleTheme} />
        </section>
      )}

      {/* Mensajes de éxito y error */}
      {message && step !== 'signed-in' && <p className="auth-message" role="status">{message}</p>}
    </main>
  )
}

export default App
