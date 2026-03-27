import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import LasHeaderApp from './LasHeaderApp.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* <App /> */}
    <LasHeaderApp />
  </StrictMode>,
)
