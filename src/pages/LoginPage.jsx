import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { REGISTRATION_FORM_URL } from '../utils/formsConfig'
import api from '../utils/api'
import toast from 'react-hot-toast'
import './LoginPage.css'

export default function LoginPage() {
  const { login, student } = useAuth()
  const navigate = useNavigate()
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [notFound, setNotFound] = useState(false)
  
  const [deferredPrompt, setDeferredPrompt] = useState(null)

  useEffect(() => {
    const handlePrompt = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', handlePrompt)
    return () => window.removeEventListener('beforeinstallprompt', handlePrompt)
  }, [])

  const handleInstall = async () => {
    if (!deferredPrompt) {
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream
      if (isIOS) {
        toast('To install on iOS: tap the Share button (square with arrow) and select "Add to Home Screen".', { duration: 6000, icon: '📲' })
      } else {
        toast.success('App is already installed or PWA is not supported by your browser.')
      }
      return
    }
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') {
      setDeferredPrompt(null)
    }
  }

  if (student) {
    navigate('/challenge', { replace: true })
    return null
  }

  // Auto redirect if other roles are already logged in
  const adminToken = localStorage.getItem('abacus_admin_token')
  if (adminToken) {
    navigate('/admin/dashboard', { replace: true })
    return null
  }
  const teacherToken = localStorage.getItem('abacus_teacher_token')
  if (teacherToken) {
    navigate('/teacher/dashboard', { replace: true })
    return null
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    if (!loginId.trim() || !password.trim()) {
      toast.error('Please enter both Login ID and password')
      return
    }
    setLoading(true)
    setNotFound(false)
    try {
      const res = await api.post('/auth/login', { loginId, password })
      
      const { role, token, user, redirectUrl } = res.data

      if (role === 'admin') {
        localStorage.setItem('abacus_admin_token', token)
        toast.success('Welcome back, Admin!')
        navigate(redirectUrl)
      } else if (role === 'teacher') {
        localStorage.setItem('abacus_teacher_token', token)
        localStorage.setItem('abacus_teacher', JSON.stringify(user))
        toast.success(`Welcome back, Teacher ${user.name}!`)
        navigate(redirectUrl)
      } else if (role === 'student') {
        localStorage.setItem('abacus_lms_student_token', token)
        login(user)
        toast.success(`Welcome back, ${user.name}!`)
        navigate(redirectUrl)
      } else {
        throw new Error('Unknown user role.')
      }

    } catch (err) {
      console.error('[Login Error]', err)
      const status = err.response?.status
      
      if (status === 401) {
        setNotFound(true)
      } else if (err.response?.data?.message) {
        toast.error(err.response.data.message)
      } else if (err.message) {
        toast.error(err.message)
      } else {
        toast.error('Something went wrong. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-bead-bar login-bead-bar--top" aria-hidden>
        {Array.from({ length: 14 }).map((_, i) => (
          <span key={i} className={`lbead lbead--${i % 3}`} style={{ '--i': i }} />
        ))}
      </div>

      <div className="login-layout">
        {/* Brand panel */}
        <div className="login-brand animate-fade">
          <div className="login-brand-logo">
            <img src="/brand-logo.jpeg" alt="Brain Mantra Logo" style={{ width: 56, height: 56, borderRadius: 14 }} />
          </div>
          <h1 className="login-brand-title">Brain Mantra</h1>
          <p className="login-brand-tagline">
            Build lightning-fast mental math skills, one day at a time.
          </p>
          <div className="login-brand-stats">
            <div className="lstat"><span className="lstat-num">100</span><span className="lstat-label">Daily challenges</span></div>
            <div className="lstat"><span className="lstat-num">5</span><span className="lstat-label">Skill levels</span></div>
            <div className="lstat"><span className="lstat-num">🔥</span><span className="lstat-label">Streak tracking</span></div>
          </div>
          
          <div style={{ marginTop: '2rem' }}>
            <button 
              onClick={handleInstall}
              className="btn btn-secondary"
              style={{ 
                background: 'rgba(255, 255, 255, 0.1)', 
                border: '1px solid rgba(255, 255, 255, 0.2)',
                color: 'white',
                backdropFilter: 'blur(5px)',
                padding: '0.6rem 1.2rem',
                borderRadius: '50px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '0.9rem',
                fontWeight: '600',
                transition: 'all 0.2s',
                boxShadow: '0 4px 15px rgba(0, 0, 0, 0.2)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.2)'
                e.currentTarget.style.transform = 'translateY(-2px)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)'
                e.currentTarget.style.transform = 'none'
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
              Install App
            </button>
          </div>
        </div>

        {/* Login form panel */}
        <div className="login-form-panel animate-pop">
          <div className="login-form-header">
            <h2 className="login-form-title">Login Portal</h2>
            <p className="login-form-subtitle">
              Enter your login ID and password to access your dashboard.
            </p>
          </div>

          <form onSubmit={handleLogin} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="loginId">Login ID</label>
              <input
                id="loginId"
                className="input-premium"
                type="text"
                placeholder="Username, email, or mobile"
                value={loginId}
                onChange={e => {
                  setLoginId(e.target.value)
                  setNotFound(false)
                }}
                autoFocus
              />
            </div>

            <div className="form-group" style={{ marginTop: '1rem' }}>
              <label className="form-label" htmlFor="password">Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="password"
                  className="input-premium"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  style={{ width: '100%', paddingRight: '2.5rem', boxSizing: 'border-box' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute',
                    right: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '1.2rem',
                    opacity: 0.6
                  }}
                >
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
            </div>

            {notFound && (
              <div className="login-not-found animate-fade" style={{ marginTop: '1rem' }}>
                <div className="login-not-found-icon">⚠</div>
                <div>
                  <p className="login-not-found-title">Login Failed</p>
                  <p className="login-not-found-text">
                    Invalid Login ID or Password. If you are a student and haven't enrolled yet,
                    please fill in the registration form.
                  </p>
                  <a
                    href={REGISTRATION_FORM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="login-register-link"
                  >
                    Go to Registration Form →
                  </a>
                </div>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary login-submit"
              disabled={loading || !loginId.trim() || !password.trim()}
              style={{ marginTop: '1.5rem' }}
            >
              {loading
                ? <><span className="btn-spinner" /> Signing in…</>
                : 'Sign In →'}
            </button>
          </form>

          <div className="login-footer-note" style={{ marginTop: '1.5rem' }}>
            <p>
              Students: Not registered yet?{' '}
              <a
                href={REGISTRATION_FORM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="login-register-link"
              >
                Fill in the enrollment form
              </a>{' '}
              and ask your teacher to activate your account.
            </p>
          </div>
        </div>
      </div>

      <div className="login-bead-bar login-bead-bar--bottom" aria-hidden>
        {Array.from({ length: 14 }).map((_, i) => (
          <span key={i} className={`lbead lbead--${(i + 1) % 3}`} style={{ '--i': i }} />
        ))}
      </div>
    </div>
  )
}
