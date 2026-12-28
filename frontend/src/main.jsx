import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { installTexCopy } from './utils/copyTex'
import './styles/theme.css'
import './styles/typography.css'

installTexCopy()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
