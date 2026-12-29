import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { PlanList } from './PlanList'
import { PlanPage } from './PlanPage'
import './style.css'

const planInAddress = () => location.hash.match(/^#\/plan\/([\w-]+)$/)?.[1]

function App() {
  const [planId, setPlanId] = useState(planInAddress)
  useEffect(() => {
    const follow = () => setPlanId(planInAddress())
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  return planId ? <PlanPage key={planId} id={planId} /> : <PlanList />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
