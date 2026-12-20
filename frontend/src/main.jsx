import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './amplify.js'
import './index.css'
import App from './App.jsx'
import './refinements.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
