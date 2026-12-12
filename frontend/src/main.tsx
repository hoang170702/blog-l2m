import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { routes } from './App'
import { AuthProvider } from './auth/AuthContext'
import { applyLang, getLang } from './lib/i18n'
import { LangProvider } from './lib/LangProvider'
import { applyPrefs, getPrefs } from './lib/readingPrefs'
import { applyTheme, getTheme } from './lib/theme'
import './index.css'

// Before the first paint, so the page does not flash light or in the default font.
applyTheme(getTheme())
applyPrefs(getPrefs())
applyLang(getLang())

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

// A data router is required for the editor's unsaved-changes guard (useBlocker).
// BASE_URL is Vite's `base` ("/" locally and on Cloudflare Pages; VITE_BASE_PATH sets another prefix).
const router = createBrowserRouter(routes, {
  basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/',
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LangProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </LangProvider>
    </QueryClientProvider>
  </StrictMode>,
)
