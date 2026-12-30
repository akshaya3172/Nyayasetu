import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { api } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { Alert } from '../components/UI'
import { BrandLogo } from '../components/BrandLogo'
import { LanguageToggle } from '../components/PublicHeader'
import { PrivacyNotice } from '../components/PrivacyNotice'
import { useLanguage } from '../context/LanguageContext'

const FIXED_STATE = 'Andhra Pradesh'
const FIXED_DISTRICT = 'West Godavari'
const PINCODE_REGEX = /^[1-9][0-9]{5}$/

function formatApiError(err, fallback) {
  if (err?.code === 'API_NOT_JSON') {
    return err.message
  }
  if (!err?.response) {
    return 'Unable to reach the NyayaSetu backend server. Please ensure the FastAPI backend is running and try again.'
  }
  const status = err.response.status
  const detail = err.response.data?.detail
  if (typeof detail === 'string' && detail.trim()) {
    return detail
  }
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item) => {
        const field = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : ''
        const msg = item?.msg || 'Invalid value'
        return field ? `${String(field).replaceAll('_', ' ')}: ${msg}` : msg
      })
      .join(' • ')
  }
  if (status === 404 || status === 405) {
    return `API endpoint unavailable (HTTP ${status}). If deployed on Vercel, configure VITE_API_BASE_URL to point to your live FastAPI backend (ending in /api) and redeploy.`
  }
  return `${fallback} (HTTP ${status})`
}

export function CitizenRegister() {
  const { saveSession } = useAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()

  const [mandals, setMandals] = useState([])
  const [villages, setVillages] = useState([])
  const [loadingMandals, setLoadingMandals] = useState(true)
  const [loadingVillages, setLoadingVillages] = useState(false)
  const [locationError, setLocationError] = useState('')

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    date_of_birth: '',
    phone: '',
    address: '',
    state: FIXED_STATE,
    district: FIXED_DISTRICT,
    mandal: '',
    village_or_town: '',
    pincode: '',
    password: '',
  })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loadVillages = useCallback(async (mandalName) => {
    if (!mandalName) {
      setVillages([])
      return
    }
    setLoadingVillages(true)
    setLocationError('')
    try {
      const res = await api.get('/locations/villages', {
        params: {
          state: FIXED_STATE,
          district: FIXED_DISTRICT,
          mandal: mandalName,
        },
      })
      const list = Array.isArray(res.data?.villages) ? res.data.villages : []
      const pin = res.data?.pincode || ''
      setVillages(list)
      setForm((f) => ({
        ...f,
        village_or_town: '',
        pincode: pin || '',
      }))
    } catch (err) {
      setVillages([])
      setForm((f) => ({ ...f, village_or_town: '', pincode: '' }))
      setLocationError(formatApiError(err, 'Could not load villages/towns for the selected mandal.'))
    } finally {
      setLoadingVillages(false)
    }
  }, [])

  const loadMandals = useCallback(async () => {
    setLoadingMandals(true)
    setLocationError('')
    try {
      const res = await api.get('/locations/west-godavari')
      const list = Array.isArray(res.data?.mandals) ? res.data.mandals : []
      if (list.length === 0) {
        setMandals([])
        setVillages([])
        setForm((f) => ({ ...f, mandal: '', village_or_town: '', pincode: '' }))
        setLocationError('No West Godavari mandals were returned by the backend server.')
        return
      }
      setMandals(list)
      setVillages([])
      setForm((f) => ({
        ...f,
        state: FIXED_STATE,
        district: FIXED_DISTRICT,
        mandal: '',
        village_or_town: '',
        pincode: '',
      }))
    } catch (err) {
      setMandals([])
      setVillages([])
      setForm((f) => ({ ...f, mandal: '', village_or_town: '', pincode: '' }))
      setLocationError(formatApiError(err, 'Could not load West Godavari mandals from the backend server.'))
    } finally {
      setLoadingMandals(false)
    }
  }, [])

  useEffect(() => {
    loadMandals()
  }, [loadMandals])

  const handleMandalChange = async (mandalName) => {
    setError('')
    setVillages([])
    const found = mandals.find((m) => m.mandal === mandalName)
    setForm((f) => ({
      ...f,
      state: FIXED_STATE,
      district: FIXED_DISTRICT,
      mandal: mandalName,
      village_or_town: '',
      pincode: found?.pincode || '',
    }))
    if (mandalName) {
      await loadVillages(mandalName)
    }
  }

  const handleVillageChange = (villageName) => {
    setError('')
    const foundMandal = mandals.find((m) => m.mandal === form.mandal)
    setForm((f) => ({
      ...f,
      village_or_town: villageName,
      pincode: foundMandal?.pincode || f.pincode,
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!form.mandal || !mandals.some((m) => m.mandal === form.mandal)) {
      setError('Please select a valid West Godavari mandal.')
      return
    }
    if (!form.village_or_town || !villages.includes(form.village_or_town)) {
      setError('Please select a valid Village / Town for the chosen mandal.')
      return
    }
    const cleanPin = (form.pincode || '').trim()
    if (!PINCODE_REGEX.test(cleanPin)) {
      setError('Please enter a valid 6-digit Indian PIN code.')
      return
    }

    setSubmitting(true)
    try {
      const res = await api.post('/auth/citizen/register', {
        ...form,
        state: FIXED_STATE,
        district: FIXED_DISTRICT,
        pincode: cleanPin,
        date_of_birth: form.date_of_birth || null,
      })
      saveSession(res.data.access_token, res.data.user)
      navigate('/citizen/family')
    } catch (err) {
      setError(formatApiError(err, 'Registration failed.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-brand-cream flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-2xl">
        <div className="flex items-center justify-between mb-5">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-900 hover:text-orange-700">
            <ArrowLeft className="h-4 w-4" /> {t.nav.home}
          </Link>
          <LanguageToggle compact />
        </div>
        <PrivacyNotice />

        <div className="card p-7 sm:p-8 shadow-lg border-amber-200">
          <div className="flex flex-col items-center text-center mb-6">
            <BrandLogo className="h-16 w-auto mb-2" />
            <h1 className="text-xl font-bold text-brand-ink">Citizen Account Registration</h1>
            <p className="text-xs text-brand-muted">West Godavari District, Andhra Pradesh</p>
          </div>

          {error && <Alert type="error" className="mb-4">{error}</Alert>}
          {locationError && (
            <Alert type="error" className="mb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{locationError}</span>
                <button
                  type="button"
                  onClick={loadMandals}
                  className="inline-flex items-center gap-1 rounded border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <RefreshCw className="h-3 w-3" /> Retry
                </button>
              </div>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="reg-name" className="label-text">Full Name</label>
              <input id="reg-name" required className="input-field" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <label htmlFor="reg-email" className="label-text">Email Address</label>
              <input id="reg-email" type="email" required className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label htmlFor="reg-phone" className="label-text">Mobile Number</label>
              <input id="reg-phone" required className="input-field" placeholder="+91-9848000000" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label htmlFor="reg-dob" className="label-text">Date of Birth</label>
              <input id="reg-dob" type="date" className="input-field" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} />
            </div>
            <div>
              <label htmlFor="reg-state" className="label-text">State</label>
              <input
                id="reg-state"
                readOnly
                aria-readonly="true"
                className="input-field bg-brand-cream text-brand-ink font-medium cursor-not-allowed"
                value={FIXED_STATE}
              />
            </div>
            <div>
              <label htmlFor="reg-dist" className="label-text">District</label>
              <input
                id="reg-dist"
                readOnly
                aria-readonly="true"
                className="input-field bg-brand-cream text-brand-ink font-medium cursor-not-allowed"
                value={FIXED_DISTRICT}
              />
            </div>
            <div>
              <label htmlFor="reg-mandal" className="label-text">Mandal (West Godavari)</label>
              <select
                id="reg-mandal"
                required
                disabled={loadingMandals || mandals.length === 0}
                className="input-field"
                value={form.mandal}
                onChange={(e) => handleMandalChange(e.target.value)}
              >
                {loadingMandals ? (
                  <option value="">Loading West Godavari mandals...</option>
                ) : mandals.length === 0 ? (
                  <option value="">No mandals available</option>
                ) : (
                  <>
                    <option value="">Select Mandal</option>
                    {mandals.map((m) => (
                      <option key={m.mandal} value={m.mandal}>
                        {m.mandal} ({m.revenue_division} Div.)
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>
            <div>
              <label htmlFor="reg-vil" className="label-text">Village / Town</label>
              <select
                id="reg-vil"
                required
                disabled={loadingVillages || !form.mandal || villages.length === 0}
                className="input-field"
                value={form.village_or_town}
                onChange={(e) => handleVillageChange(e.target.value)}
              >
                {loadingVillages ? (
                  <option value="">Loading villages / towns...</option>
                ) : !form.mandal ? (
                  <option value="">Select Mandal first</option>
                ) : villages.length === 0 ? (
                  <option value="">No villages / towns available</option>
                ) : (
                  <>
                    <option value="">Select Village / Town</option>
                    {villages.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </>
                )}
              </select>
            </div>
            <div>
              <label htmlFor="reg-pin" className="label-text">PIN Code</label>
              <input
                id="reg-pin"
                required
                maxLength={6}
                inputMode="numeric"
                pattern="[1-9][0-9]{5}"
                title="Enter a valid 6-digit Indian PIN code"
                placeholder="Auto-filled on mandal selection"
                className="input-field"
                value={form.pincode}
                onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="reg-addr" className="label-text">Complete Residential Address</label>
              <textarea id="reg-addr" rows={2} required className="input-field" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="reg-pw" className="label-text">Create Password (min 8 characters)</label>
              <input id="reg-pw" type="password" minLength={8} required className="input-field" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <div className="sm:col-span-2 pt-2">
              <button
                type="submit"
                disabled={submitting || loadingMandals || loadingVillages}
                className="btn-primary w-full"
              >
                {submitting ? 'Creating Account...' : 'Register & Proceed to 5-Step Family Registration'}
              </button>
            </div>
          </form>

          <p className="mt-5 text-center text-xs text-brand-muted">
            Already registered? <Link to="/login/citizen" className="font-semibold text-amber-700 hover:underline">Sign in here</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
