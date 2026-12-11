import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import { useEditor } from './store/editor'
import { useDataStore } from './store/data'

// 调试句柄:方便在控制台 / 自动化测试里检查编辑器状态
;(window as any).__datav = { editor: useEditor, data: useDataStore }

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
