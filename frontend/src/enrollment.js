import { fetchAuthSession } from './auth.js'

const API_BASE_URL = 'https://xedgq4e9ie.execute-api.ap-south-1.amazonaws.com'

export async function enrollAsVolunteer() {
  const session = await fetchAuthSession()
  const token = session.tokens?.idToken?.toString()
  if (!token) throw new Error('Your session has expired. Please sign in again.')
  const response = await fetch(`${API_BASE_URL}/auth/enroll-volunteer`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  })
  let payload
  try { payload = await response.json() } catch { throw new Error(`Enrollment returned an unreadable response (${response.status}).`) }
  if (!response.ok) throw new Error(payload.error || `Volunteer enrollment failed (${response.status}).`)
  return payload
}
