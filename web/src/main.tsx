import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HowItWorks } from './About'
import { PlanList } from './PlanList'
import { PlanPage } from './PlanPage'
import { loadSettings, showSettings } from './settings'
import './style.css'

showSettings(loadSettings())

function App() {
  const [address, setAddress] = useState(location.hash)
  useEffect(() => {
    const follow = () => setAddress(location.hash)
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  if (address === '#/nasil-calisiyor') return <HowItWorks />
  const planId = address.match(/^#\/plan\/([\w-]+)$/)?.[1]
  return planId ? <PlanPage key={planId} id={planId} /> : <PlanList />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
