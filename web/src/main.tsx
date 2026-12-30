import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HowItWorks } from './About'
import { Guide } from './guide/Guide'
import { language } from './language'
import { PlanList } from './PlanList'
import { PlanPage } from './PlanPage'
import { loadSettings, showSettings } from './settings'
import './style.css'

document.documentElement.lang = language
showSettings(loadSettings())

function App() {
  const [address, setAddress] = useState(location.hash)
  useEffect(() => {
    const follow = () => setAddress(location.hash)
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  if (address === '#/nasil-calisiyor' || address === '#/how-it-works') return <HowItWorks />
  if (address === '#/rehber' || address === '#/guide') return <Guide />
  const planId = address.match(/^#\/plan\/([\w-]+)$/)?.[1]
  return planId ? <PlanPage key={planId} id={planId} /> : <PlanList />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
