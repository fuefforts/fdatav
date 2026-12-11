import { useRoute } from './router'
import { ScreenListPage } from './pages/ScreenList'
import { EditorPage } from './pages/Editor'
import { ViewerPage } from './pages/Viewer'

export default function App() {
  const route = useRoute()
  if (route.name === 'editor') return <EditorPage key={route.id} id={route.id} />
  if (route.name === 'view') return <ViewerPage key={route.id} id={route.id} />
  return <ScreenListPage />
}
