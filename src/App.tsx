import { useAudience } from './store/useAudience'
import { SearchScreen } from './components/SearchScreen'
import { AudienceScreen } from './components/AudienceScreen'

export default function App() {
  const screen = useAudience((s) => s.screen)
  return screen === 'search' ? <SearchScreen /> : <AudienceScreen />
}
