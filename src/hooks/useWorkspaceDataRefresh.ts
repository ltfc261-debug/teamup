import { useEffect, useRef } from 'react'

type RefreshHandler = () => Promise<unknown>
type ErrorHandler = (cause: unknown) => void

export function useWorkspaceDataRefresh(refresh: RefreshHandler, onError: ErrorHandler) {
  const refreshRef = useRef(refresh)
  const errorRef = useRef(onError)
  refreshRef.current = refresh
  errorRef.current = onError

  useEffect(() => {
    let active = true
    const handleChange = () => {
      try {
        void Promise.resolve(refreshRef.current()).catch((cause: unknown) => {
          if (active) errorRef.current(cause)
        })
      } catch (cause) {
        if (active) errorRef.current(cause)
      }
    }
    window.addEventListener('teamup:data-changed', handleChange)
    return () => {
      active = false
      window.removeEventListener('teamup:data-changed', handleChange)
    }
  }, [])
}
