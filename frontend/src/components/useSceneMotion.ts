import { useEffect, useRef } from 'react'

export function useSceneMotion() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const scene = ref.current!
    const media = matchMedia('(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)')
    const hardware = navigator as Navigator & { deviceMemory?: number }
    const light = navigator.hardwareConcurrency <= 2 || (hardware.deviceMemory ?? 8) <= 2
    scene.dataset.light = String(light)
    let frame = 0
    function reset() {
      cancelAnimationFrame(frame)
      frame=0
      for (const key of ['--px','--py','--mx','--my']) scene.style.removeProperty(key)
    }
    function move(event: PointerEvent) {
      if (!media.matches || light || document.hidden || event.pointerType!=='mouse') return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const target = (event.target as Element).closest('.start,.seal')
        const rect = target?.getBoundingClientRect()
        scene.style.setProperty('--mx', rect ? ((event.clientX - rect.left - rect.width / 2) * .04) + 'px' : '0px')
        scene.style.setProperty('--my', rect ? ((event.clientY - rect.top - rect.height / 2) * .1) + 'px' : '0px')
        scene.style.setProperty('--px', ((event.clientX / innerWidth - .5) * 7) + 'px')
        scene.style.setProperty('--py', ((event.clientY / innerHeight - .5) * 5) + 'px')
      })
    }
    scene.addEventListener('pointermove', move)
    scene.addEventListener('pointerleave', reset)
    media.addEventListener('change', reset)
    document.addEventListener('visibilitychange',reset)
    return () => {
      reset()
      scene.removeEventListener('pointermove', move)
      scene.removeEventListener('pointerleave', reset)
      media.removeEventListener('change', reset)
      document.removeEventListener('visibilitychange',reset)
    }
  }, [])
  return ref
}
