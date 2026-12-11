import { create } from 'zustand'
import type { DataFrame } from '../types'
import { api } from '../api'

interface DataState {
  frames: Record<string, DataFrame>
  loading: Record<string, boolean>
  errors: Record<string, string>
  fetchFrame: (id: string) => Promise<DataFrame | null>
  clear: () => void
}

/** 运行时数据缓存:编辑器与预览共用,rAF 渲染循环直接读取 */
export const useDataStore = create<DataState>((set, get) => ({
  frames: {},
  loading: {},
  errors: {},

  fetchFrame: async (id) => {
    set((s) => ({ loading: { ...s.loading, [id]: true } }))
    try {
      const frame = await api.runDataset(id)
      set((s) => ({
        frames: { ...s.frames, [id]: frame },
        loading: { ...s.loading, [id]: false },
        errors: { ...s.errors, [id]: '' },
      }))
      return frame
    } catch (err: any) {
      set((s) => ({
        loading: { ...s.loading, [id]: false },
        errors: { ...s.errors, [id]: err?.message || '数据加载失败' },
      }))
      return null
    }
  },

  clear: () => set({ frames: {}, loading: {}, errors: {} }),
}))
