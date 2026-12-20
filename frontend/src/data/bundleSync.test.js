import test from 'node:test'
import assert from 'node:assert/strict'
import { createBundleSynchronizer, refreshAfterActiveRequest } from './bundleSync.js'

function eventTarget(visibilityState) {
  const listeners = new Map()
  return {
    visibilityState,
    addEventListener(name, handler) { listeners.set(name, handler) },
    removeEventListener(name, handler) { if (listeners.get(name) === handler) listeners.delete(name) },
    emit(name) { listeners.get(name)?.() },
    listeners,
  }
}

function platform() {
  const documentTarget = eventTarget('visible')
  const windowTarget = eventTarget()
  let callback
  let intervalId
  const timer = {
    setInterval(handler, delay) { callback = handler; intervalId = delay; return handler },
    clearInterval(handler) { if (handler === callback) callback = null },
  }
  return { documentTarget, windowTarget, timer, tick: () => callback?.(), get intervalId() { return intervalId } }
}

test('bundle synchronizer polls every ten seconds and refreshes on visible and focus', async () => {
  const env = platform()
  let calls = 0
  const sync = createBundleSynchronizer(async () => { calls += 1 }, undefined, env)
  const stop = sync.start()

  assert.equal(env.intervalId, 10_000)
  env.tick()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls, 1)

  env.documentTarget.visibilityState = 'hidden'
  env.documentTarget.emit('visibilitychange')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls, 1)

  env.documentTarget.visibilityState = 'visible'
  env.documentTarget.emit('visibilitychange')
  env.windowTarget.emit('focus')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls, 2)
  stop()
})

test('bundle synchronizer prevents overlapping refreshes and cleans up timers and listeners', async () => {
  const env = platform()
  let calls = 0
  let finish
  const sync = createBundleSynchronizer(() => {
    calls += 1
    return new Promise((resolve) => { finish = resolve })
  }, undefined, env)
  const stop = sync.start()
  const first = sync.refresh()
  env.tick()
  env.windowTarget.emit('focus')
  assert.equal(calls, 1)
  finish()
  await first
  stop()
  assert.equal(env.documentTarget.listeners.size, 0)
  assert.equal(env.windowTarget.listeners.size, 0)
  assert.equal(await sync.refresh(), false)
  assert.equal(calls, 1)
})

test('temporary refresh errors are reported and later refreshes can succeed', async () => {
  const env = platform()
  const errors = []
  let shouldFail = true
  const sync = createBundleSynchronizer(async () => {
    if (shouldFail) throw new Error('temporary network issue')
  }, (error) => errors.push(error.message), env)

  assert.equal(await sync.refresh(), false)
  assert.deepEqual(errors, ['temporary network issue'])
  shouldFail = false
  assert.equal(await sync.refresh(), true)
})

test('mutation refresh waits for an active poll and performs a fresh request afterward', async () => {
  const order = []
  let finish
  let active = new Promise((resolve) => { finish = resolve })
  const refresh = async () => { order.push('fresh refresh') }
  const operation = refreshAfterActiveRequest(refresh, () => active)
  order.push('mutation completed')
  finish()
  await operation
  assert.deepEqual(order, ['mutation completed', 'fresh refresh'])
  active = null
})
