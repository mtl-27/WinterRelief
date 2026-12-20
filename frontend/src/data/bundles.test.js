import test from 'node:test'
import assert from 'node:assert/strict'
import { BundleApiError, mutateAndRefresh } from './bundles.js'

test('409 mutation refetches latest bundles and reports conflict', async () => {
  let refreshCount = 0
  const outcome = await mutateAndRefresh(
    async () => { throw new BundleApiError(409, 'Bundle is not available to claim') },
    async () => { refreshCount += 1 },
  )

  assert.equal(refreshCount, 1)
  assert.deepEqual(outcome, { conflict: true })
})

test('successful mutation refreshes bundles and returns the result', async () => {
  let refreshCount = 0
  const outcome = await mutateAndRefresh(
    async () => ({ id: 'bundle-1', status: 'CLAIMED' }),
    async () => { refreshCount += 1 },
  )

  assert.equal(refreshCount, 1)
  assert.deepEqual(outcome, { result: { id: 'bundle-1', status: 'CLAIMED' }, conflict: false })
})

test('non-conflict errors do not trigger an extra refresh', async () => {
  let refreshCount = 0
  await assert.rejects(
    mutateAndRefresh(async () => { throw new BundleApiError(403, 'Forbidden') }, async () => { refreshCount += 1 }),
    /Forbidden/,
  )
  assert.equal(refreshCount, 0)
})
