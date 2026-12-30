import { useEffect, useRef, useState } from 'react'

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** The pointer gets there first, then something happens. */
const ARRIVE = 1100

/** Goes through the steps of a scene again and again while the picture is on the screen. */
export function usePlay(steps: number, stepTime: number) {
  const [step, setStep] = useState(0)
  const [done, setDone] = useState(still)
  const [playing, setPlaying] = useState(() => !still())
  const [visible, setVisible] = useState(false)
  const picture = useRef<HTMLDivElement>(null)
  const show = (next: number) => {
    setStep(next)
    setDone(still())
  }
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.5 })
    watch.observe(picture.current!)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    if (!visible || done) return
    const timer = setTimeout(() => setDone(true), ARRIVE)
    return () => clearTimeout(timer)
  }, [visible, done, step])
  useEffect(() => {
    if (!visible || !playing) return
    const timer = setTimeout(() => show((step + 1) % steps), stepTime)
    return () => clearTimeout(timer)
  }, [visible, playing, step, steps, stepTime])
  return { step, done, playing, setPlaying, visible, picture, show }
}
