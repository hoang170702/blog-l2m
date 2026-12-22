import { useEffect } from 'react'
import { Navigate } from 'react-router'
import { Spinner } from '../components/Status'
import { isGamePath } from './returnPath'

/** Goes to a same-site path after sign-in: inside the app with the router, to a game with a page load. */
export function ReturnTo({ path }: { path: string }) {
  const game = isGamePath(path)
  useEffect(() => {
    if (game) window.location.replace(path)
  }, [game, path])
  if (game) return <Spinner />
  return <Navigate to={path} replace />
}
