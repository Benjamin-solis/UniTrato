
import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'

type University = {
  name: string
  email_domain: string
}

function App() {
  const [universities, setUniversities] = useState<University[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function loadUniversities() {
      const { data, error } = await supabase
        .from('universities')
        .select('name, email_domain')
        .eq('is_active', true)
        .order('name')

      if (error) {
        setError(error.message)
      } else {
        setUniversities(data ?? [])
      }

      setLoading(false)
    }

    loadUniversities()
  }, [])

  return (
    <main style={{ padding: '40px', fontFamily: 'Arial' }}>
      <h1>UniTrato 🎓</h1>
      <p>Compraventa verificada entre estudiantes</p>

      <h2>Universidades disponibles</h2>

      {loading && <p>Conectando con Supabase...</p>}

      {error && <p>Error: {error}</p>}

      {!loading && !error && universities.length === 0 && (
        <p>No hay universidades disponibles.</p>
      )}

      {universities.map((university) => (
        <div key={university.email_domain}>
          <h3>{university.name}</h3>
          <p>{university.email_domain}</p>
        </div>
      ))}
    </main>
  )
}

export default App
