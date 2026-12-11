import { useRoute } from './router'
import { ScreenListPage } from './pages/ScreenList'
import { MarketPage } from './pages/Market'
import { EditorPage } from './pages/Editor'
import { ViewerPage } from './pages/Viewer'

export default function App() {
  const route = useRoute()
  if (route.name === 'market') return <MarketPage />
  if (route.name === 'editor') return <EditorPage key={route.id} id={route.id} />
  if (route.name === 'view') return <ViewerPage key={route.id} id={route.id} />
  if (route.name === 'publish') return <ViewerPage key={route.id} id={route.id} bare />
  return <ScreenListPage />
}
