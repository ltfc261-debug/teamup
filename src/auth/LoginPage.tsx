import { useEffect, useState, type FormEvent } from 'react'
import './auth.css'

export default function LoginPage({
  onLogin,
  initialError,
}: {
  onLogin: (email: string, password: string) => Promise<void>
  initialError?: string
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(initialError || '')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => setError(initialError || ''), [initialError])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await onLogin(email, password)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign-in failed. Try again.')
    } finally {
      setSubmitting(false)
      setPassword('')
    }
  }

  return (
    <main className="auth-page">
      <section aria-labelledby="auth-title" className="auth-card">
        <div aria-hidden="true" className="auth-brand-mark"><span /><span /><span /></div>
        <p className="auth-brand-name">team<span>up</span></p>
        <p className="auth-eyebrow">YOUR WORKSPACE, TOGETHER</p>
        <h1 id="auth-title">Welcome back</h1>
        <p className="auth-description">Sign in to continue to your Team UP workspace.</p>
        <form className="auth-form" onSubmit={submit}>
          <label>
            <span>Email address</span>
            <input
              autoComplete="username"
              autoFocus
              maxLength={254}
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label>
            <span>Password</span>
            <input
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-submit" disabled={submitting} type="submit">
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="auth-footer">Need access? Contact your workspace administrator.</p>
      </section>
    </main>
  )
}
