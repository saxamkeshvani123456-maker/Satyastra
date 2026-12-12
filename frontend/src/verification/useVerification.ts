import { useEffect, useRef, useState } from 'react'
import type { Options, Report, Verify } from './types'

type State<Output> = { phase: 'idle' | 'cancelled' | 'submitting' | 'loading' }
  | { phase: 'success'; report: Output } | { phase: 'error'; message: string }

export function useVerification<Input, Output extends Report>(verify: Verify<Input, Output>) {
  const [options,setOptions]=useState<Options>({mode:'combined',depth:'quick',language:'auto'})
  const [state, setState] = useState<State<Output>>({ phase: 'idle' })
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function submit(input: Input) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setState({ phase: 'submitting' })
    try {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setState({ phase: 'loading' })
      const report = await verify(input, controller.signal, options)
      if (!controller.signal.aborted) setState({ phase: 'success', report })
    } catch (error) {
      if (!controller.signal.aborted) setState({ phase: 'error', message: error instanceof Error ? error.message : 'Verification could not be completed.' })
    } finally {
      if (request.current === controller) request.current = null
    }
  }
  function cancel() {
    request.current?.abort()
    request.current = null
    setState({ phase: 'cancelled' })
  }
  return { options, setOptions, state, submit, cancel, reset: () => setState({ phase: 'idle' }) }
}
