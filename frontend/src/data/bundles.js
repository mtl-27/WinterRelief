const STORAGE_KEY = 'winterrelief-demo-bundles-v1'

const sampleBundles = [
  { id: 'WR-1042', title: 'A warmer start', category: 'Blankets', quantity: 12, centre: 'Northside Community Centre', address: '18 Willow Lane, Northside', instructions: 'Ask for Maya at the front desk. Loading bay is beside the blue entrance.', status: 'AVAILABLE', createdAt: '2026-11-12T09:30:00.000Z', volunteer: '' },
  { id: 'WR-1041', title: 'Winter layers for families', category: 'Warm Clothes', quantity: 24, centre: 'Harbor Street Outreach', address: '240 Harbor Street, Old Town', instructions: 'Bundles are packed in two labelled cartons.', status: 'CLAIMED', createdAt: '2026-11-10T14:15:00.000Z', volunteer: 'Jordan Lee' },
  { id: 'WR-1040', title: 'Coats for cold mornings', category: 'Jackets', quantity: 16, centre: 'Maple Grove Donation Hub', address: '7 Maple Grove Road, Eastside', instructions: 'Ring the side door bell on arrival.', status: 'PICKED_UP', createdAt: '2026-11-09T11:00:00.000Z', volunteer: 'Jordan Lee' },
  { id: 'WR-1039', title: 'Blankets for neighbors', category: 'Blankets', quantity: 10, centre: 'Northside Community Centre', address: '18 Willow Lane, Northside', instructions: 'Collect from the reception desk.', status: 'DELIVERED', createdAt: '2026-11-06T08:20:00.000Z', volunteer: 'Jordan Lee' },
  { id: 'WR-1038', title: 'Everyday warm layers', category: 'Warm Clothes', quantity: 18, centre: 'Cedar Lane Family Services', address: '65 Cedar Lane, West End', instructions: 'Please use the accessible entrance.', status: 'AVAILABLE', createdAt: '2026-11-04T16:45:00.000Z', volunteer: '' },
]

export function getBundles() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sampleBundles))
      return sampleBundles
    }
    const parsed = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed : sampleBundles
  } catch {
    return sampleBundles
  }
}

function saveBundles(bundles) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bundles))
}

function nextBundleId(bundles) {
  const largest = bundles.reduce((max, bundle) => Math.max(max, Number(bundle.id.replace('WR-', '')) || 0), 1000)
  return `WR-${largest + 1}`
}

export function createBundle(details) {
  const bundles = getBundles()
  const bundle = { ...details, id: nextBundleId(bundles), status: 'AVAILABLE', volunteer: '', createdAt: new Date().toISOString() }
  saveBundles([bundle, ...bundles])
  return bundle
}

export function updateBundle(bundleId, update) {
  const bundles = getBundles()
  const target = bundles.find((bundle) => bundle.id === bundleId)
  if (!target) throw new Error('This bundle could not be found. Refresh and try again.')
  if (target.status !== update.from) throw new Error('This bundle has already changed. Refresh the dashboard to see its latest status.')
  const changed = bundles.map((bundle) => bundle.id === bundleId ? { ...bundle, status: update.to, ...(update.volunteer ? { volunteer: update.volunteer } : {}) } : bundle)
  saveBundles(changed)
  return changed
}

export function clearDemoBundles() {
  localStorage.removeItem(STORAGE_KEY)
}

export const categories = ['Blankets', 'Jackets', 'Warm Clothes']
export const statuses = ['AVAILABLE', 'CLAIMED', 'PICKED_UP', 'DELIVERED']
