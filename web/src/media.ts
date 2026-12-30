import { useSyncExternalStore } from 'react'

const phone = matchMedia('(max-width: 40rem)')
const follow = (changed: () => void) => {
  phone.addEventListener('change', changed)
  return () => phone.removeEventListener('change', changed)
}

/** Small screens get other elements, not just other sizes: cards instead of tables, one day instead of a week. */
export const usePhone = () => useSyncExternalStore(follow, () => phone.matches)
