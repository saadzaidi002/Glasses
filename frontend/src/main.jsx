import { createRoot } from 'react-dom/client'
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import Dashboard from './Dashboard.jsx'
import Landing from './Landing.jsx'
import Login from './Login.jsx'
import './style.css'

const pages = { '/login': Login, '/app': Dashboard }
const Page = pages[window.location.pathname.replace(/\/$/, '')] ?? Landing
createRoot(document.getElementById('root')).render(<Page />)
