import { useRef, useState } from 'react'

/** Keep inspection state across scene rebuilds without tying it to engine data. */
export function useExplodedCutaway() {
  const [exploded, setExploded] = useState(false)
  const explodedViewRef = useRef(false)
  const separateAssembliesRef = useRef<((enabled: boolean) => void) | null>(null)
  const toggleExploded = () => {
    const enabled = !explodedViewRef.current
    explodedViewRef.current = enabled
    setExploded(enabled)
    separateAssembliesRef.current?.(enabled)
  }
  return { exploded, explodedViewRef, separateAssembliesRef, toggleExploded }
}
