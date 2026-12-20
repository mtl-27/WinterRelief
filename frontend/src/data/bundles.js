import { fetchAuthSession } from '../auth.js'

const API_BASE_URL = 'https://xedgq4e9ie.execute-api.ap-south-1.amazonaws.com'
export const categories = ['Blankets', 'Jackets', 'Warm Clothes']

export class BundleApiError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'BundleApiError'
    this.status = status
  }
}

async function request(path, { method = 'GET', body } = {}) {
  const session = await fetchAuthSession()
  const token = session.tokens?.idToken?.toString()
  if (!token) throw new Error('Your session has expired. Please sign in again.')
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  let payload
  try { payload = await response.json() } catch { throw new Error(`The API returned an unreadable response (${response.status}).`) }
  if (!response.ok) throw new BundleApiError(response.status, payload.details || payload.error || payload.message || `Request failed (${response.status}).`)
  return payload
}

export async function mutateAndRefresh(mutation, refresh) {
  try {
    const result = await mutation()
    await refresh()
    return { result, conflict: false }
  } catch (error) {
    if (error.status !== 409) throw error
    await refresh()
    return { conflict: true }
  }
}

function mapBundle(bundle) {
  const firstItem = bundle.items?.[0] || {}
  return {
    id: bundle.bundleId,
    title: firstItem.title || 'Winter supplies',
    category: firstItem.category || 'Warm Clothes',
    quantity: bundle.quantity,
    centre: bundle.centerId,
    address: bundle.location?.address || '',
    instructions: bundle.location?.instructions || '',
    status: bundle.status,
    volunteerId: bundle.claimedBy || '',
    volunteer: bundle.claimedBy || '',
    createdAt: bundle.createdAt,
  }
}

export async function getBundles() {
  const result = await request('/bundles')
  return result.bundles.map(mapBundle)
}

export async function createBundle(details) {
  const result = await request('/bundles', {
    method: 'POST',
    body: {
      items: [{ title: details.title, category: details.category }],
      quantity: Number(details.quantity),
      location: { address: details.address, ...(details.instructions ? { instructions: details.instructions } : {}) },
    },
  })
  return mapBundle(result.bundle)
}

export async function claimBundle(bundleId) {
  const result = await request('/bundles/claim', { method: 'POST', body: { bundleId } })
  return mapBundle(result.bundle)
}

export async function updateBundleStatus(bundleId, status) {
  const result = await request('/bundles/status', { method: 'PATCH', body: { bundleId, status } })
  return mapBundle(result.bundle)
}
