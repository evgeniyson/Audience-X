import { useEffect } from 'react'
import { openShared, useAudience } from './store/useAudience'
import { SearchScreen } from './components/SearchScreen'
import { AudienceScreen } from './components/AudienceScreen'
import { parseShare } from './lib/share'

export default function App() {
  const screen = useAudience((s) => s.screen)
  useEffect(() => {
    // Ссылка «Поделиться»: #a=vk:club123&f=…
    const shared = parseShare(location.hash)
    if (!shared) return
    history.replaceState(null, '', location.pathname + location.search)
    void openShared(shared)
  }, [])
  return screen === 'search' ? <SearchScreen /> : <AudienceScreen />
}
