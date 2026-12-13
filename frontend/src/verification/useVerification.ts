import { useEffect, useRef, useState } from 'react'
import type { Options, Report, Verify } from './types'
import { VerificationError } from './api'

type State<Output> = { phase: 'idle' | 'cancelled' | 'submitting' | 'loading' }
  | { phase: 'success'; report: Output; browserSeconds: number } | { phase: 'error'; message: string }

export function useVerification<Input, Output extends Report>(verify: Verify<Input, Output>, initialMode: Options['mode'] = 'combined') {
  const [options,setOptions]=useState<Options>({mode:initialMode,depth:'quick',language:'auto'})
  const [state, setState] = useState<State<Output>>({ phase: 'idle' })
  const [retrySeconds, setRetrySeconds] = useState(0)
  const request = useRef<AbortController | null>(null)
  const retryAt = useRef(0)
  const waitingToRetry = retrySeconds > 0
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!waitingToRetry) return
    const timer = window.setInterval(() => setRetrySeconds(Math.max(0, Math.ceil((retryAt.current - Date.now()) / 1000))), 250)
    return () => window.clearInterval(timer)
  }, [waitingToRetry])
  async function submit(input: Input) {
    if (request.current || retryAt.current > Date.now()) return
    const started = performance.now()
    const controller = new AbortController()
    request.current = controller
    setState({ phase: 'submitting' })
    try {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setState({ phase: 'loading' })
      const report = await verify(input, controller.signal, options)
      if (!controller.signal.aborted) setState({ phase: 'success', report, browserSeconds: (performance.now() - started) / 1000 })
    } catch (error) {
      if (!controller.signal.aborted) {
        retryAt.current = error instanceof VerificationError ? error.retryAt : 0
        setRetrySeconds(Math.max(0, Math.ceil((retryAt.current - Date.now()) / 1000)))
        setState({ phase: 'error', message: error instanceof Error ? error.message : 'Verification could not be completed.' })
      }
    } finally {
      if (request.current === controller) request.current = null
    }
  }
  function cancel() {
    request.current?.abort()
    request.current = null
    setState({ phase: 'cancelled' })
  }
  return { options, setOptions, state, submit, cancel, retrySeconds, reset: () => setState({ phase: 'idle' }) }
}
