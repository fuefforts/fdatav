import { useEffect, useState } from 'react'
import type { AssetMeta, MarketIcon, MarketItem } from '../types'
import { iconDataUrl, importIconToAssets } from '../lib/market'
import { api } from '../api'
import { Icon } from './Icons'

/**
 * 图片素材库：本地已上传的资源 + 从网址导入（服务端下载后落到本地，避免跨域和外链失效）。
 * 拓扑图的设备节点、图片组件都用它选图。
 */

export function AssetPicker({
  onPick,
  onClose,
  title = '选择图片',
}: {
  onPick: (url: string) => void
  onClose: () => void
  title?: string
}) {
  const [items, setItems] = useState<AssetMeta[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'local' | 'market'>('local')
  const [market, setMarket] = useState<MarketItem[]>([])
  const [marketLoading, setMarketLoading] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [marketMode, setMarketMode] = useState<'screens' | 'icons'>('screens')
  const [icons, setIcons] = useState<MarketIcon[]>([])
  const [iconCats, setIconCats] = useState<{ key: string; label: string; count: number }[]>([])
  const [iconCat, setIconCat] = useState('all')
  const [iconLoading, setIconLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await api.listAssets()
      setItems(res.items)
      setTotal(res.total)
      setError('')
    } catch (err: any) {
      setError(err.message || '读取素材失败')
    } finally {
      setLoading(false)
    }
  }

  const loadMarket = async (refresh = false) => {
    setMarketLoading(true)
    try {
      const res = await api.listMarket(refresh)
      setMarket(res.items)
      setError('')
    } catch (err: any) {
      setError(err.message || '素材市场读取失败')
    } finally {
      setMarketLoading(false)
    }
  }

  const loadIcons = async (cat = iconCat) => {
    setIconLoading(true)
    try {
      const res = await api.listMarketIcons({ category: cat === 'all' ? '' : cat, keyword, page: 1, pageSize: 60 })
      setIcons(res.items)
      setIconCats(res.categories)
      setError('')
    } catch (err: any) {
      setError(err.message || '图标库读取失败')
    } finally {
      setIconLoading(false)
    }
  }

  const pickIcon = async (icon: MarketIcon) => {
    setBusy(true)
    try {
      const url = await importIconToAssets(icon)
      onPick(url)
      onClose()
    } catch (err: any) {
      setError(err.message || '图标导入失败')
    } finally {
      setBusy(false)
    }
  }

  /** 素材市场里点一张：先下载进本地素材库，再直接用它 */
  const pickFromMarket = async (item: MarketItem) => {
    setBusy(true)
    try {
      const res = await api.importAsset(item.image)
      onPick(res.url)
      onClose()
    } catch (err: any) {
      setError(err.message || '导入失败')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    load()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const importFromUrl = async () => {
    const value = url.trim()
    if (!value || busy) return
    setBusy(true)
    try {
      await api.importAsset(value)
      setUrl('')
      await load()
    } catch (err: any) {
      setError(err.message || '导入失败')
    } finally {
      setBusy(false)
    }
  }

  const upload = (file: File) => {
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        await api.uploadAsset(file.name, file.type || 'image/png', String(reader.result))
        await load()
      } catch (err: any) {
        setError(err.message || '上传失败')
      }
    }
    reader.readAsDataURL(file)
  }

  const remove = async (id: string) => {
    try {
      await api.deleteAsset(id)
      await load()
    } catch (err: any) {
      setError(err.message || '删除失败')
    }
  }

  return (
    <div
      className="modal-mask"
      data-asset-picker="1"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" style={{ width: 'min(760px, 92vw)' }}>
        <div className="modal-head">
          <Icon name="image" size={18} />
          <h3>{title}</h3>
          <span className="chip">{total} 张素材</span>
          <button className="icon-btn" onClick={onClose} title="关闭">
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="seg" style={{ marginBottom: 10 }}>
            <button className={tab === 'local' ? 'active' : ''} onClick={() => setTab('local')}>
              本地素材
            </button>
            <button
              className={tab === 'market' ? 'active' : ''}
              onClick={() => {
                setTab('market')
                if (!market.length && !marketLoading) loadMarket()
              }}
            >
              素材市场
            </button>
          </div>

          {tab === 'market' && (
            <>
              <div className="seg" style={{ marginBottom: 10, maxWidth: 280 }}>
                <button
                  className={marketMode === 'screens' ? 'active' : ''}
                  onClick={() => setMarketMode('screens')}
                >
                  大屏模板图
                </button>
                <button
                  className={marketMode === 'icons' ? 'active' : ''}
                  onClick={() => {
                    setMarketMode('icons')
                    if (!icons.length && !iconLoading) loadIcons()
                  }}
                >
                  设备图标
                </button>
              </div>

              {marketMode === 'icons' && (
                <>
                  <div className="row" style={{ gap: 8, marginBottom: 10 }}>
                    <input
                      className="input"
                      placeholder="搜索图标名称"
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') loadIcons()
                      }}
                    />
                    <button className="btn sm" onClick={() => loadIcons()} disabled={iconLoading}>
                      搜索
                    </button>
                  </div>
                  <div className="market-chipbar" style={{ marginBottom: 10 }}>
                    <button
                      className={`market-chip ${iconCat === 'all' ? 'active' : ''}`}
                      onClick={() => {
                        setIconCat('all')
                        loadIcons('all')
                      }}
                    >
                      全部
                    </button>
                    {iconCats.slice(0, 8).map((c) => (
                      <button
                        key={c.key}
                        className={`market-chip ${iconCat === c.key ? 'active' : ''}`}
                        onClick={() => {
                          setIconCat(c.key)
                          loadIcons(c.key)
                        }}
                      >
                        {c.label}
                        <span className="count">{c.count}</span>
                      </button>
                    ))}
                  </div>
                  <div className="hint" style={{ marginBottom: 8 }}>
                    点一个图标 = 转成 SVG 存进素材库并直接套用。
                  </div>
                  {iconLoading ? (
                    <div className="hint">读取图标库…</div>
                  ) : (
                    <div className="icon-grid">
                      {icons.map((ic) => (
                        <div className="icon-card" key={ic.id} onClick={() => pickIcon(ic)} title={ic.fullname}>
                          <div className="icon-preview">
                            <img src={iconDataUrl(ic.svg) || ic.image} alt={ic.name} loading="lazy" />
                          </div>
                          <div className="icon-name">{ic.name}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {marketMode === 'screens' && (
                <>
              <div className="row" style={{ gap: 8, marginBottom: 10 }}>
                <input
                  className="input"
                  placeholder="搜索素材名称 / 作者"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                />
                <button className="btn sm ghost" onClick={() => loadMarket(true)} disabled={marketLoading} title="刷新素材源">
                  <Icon name="refresh" size={12} />
                </button>
              </div>
              <div className="hint" style={{ marginBottom: 10 }}>
                点一张即可「下载到本地素材库 + 直接使用」；这些是公开模板库的缩略图，整屏底图或设备图都能用。
              </div>
              {marketLoading ? (
                <div className="hint">读取素材市场…</div>
              ) : (
                <div className="asset-grid">
                  {market
                    .filter((it) => {
                      const kw = keyword.trim().toLowerCase()
                      return !kw || it.name.toLowerCase().includes(kw) || it.ownerName.toLowerCase().includes(kw)
                    })
                    .slice(0, 60)
                    .map((it) => (
                      <div key={it.id + it.image} className="asset-item" onClick={() => pickFromMarket(it)} title={it.name}>
                        <img src={it.image} alt={it.name} loading="lazy" />
                        <div className="name">{it.name}</div>
                      </div>
                    ))}
                </div>
              )}
                </>
              )}
            </>
          )}

          {tab === 'local' && (
            <>
          <div className="row" style={{ gap: 8, marginBottom: 10 }}>
            <label className="btn sm" style={{ cursor: 'pointer', flex: 'none' }}>
              <Icon name="plus" size={12} /> 上传本地图片
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) upload(file)
                  e.target.value = ''
                }}
              />
            </label>
            <input
              className="input"
              placeholder="粘贴图片网址，例如 https://…/device.png"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') importFromUrl()
              }}
            />
            <button className="btn sm primary" onClick={importFromUrl} disabled={busy || !url.trim()}>
              {busy ? '导入中…' : '导入网址'}
            </button>
          </div>

          <div className="hint" style={{ marginBottom: 10 }}>
            外部图片会在服务端下载后存到本地素材库，之后不依赖外链，也不会有跨域问题。
          </div>

          {error && (
            <div className="error-text" style={{ marginBottom: 8 }}>
              {error}
            </div>
          )}

          {loading ? (
            <div className="hint">读取素材…</div>
          ) : items.length ? (
            <div className="asset-grid">
              {items.map((it) => (
                <div
                  key={it.id}
                  className="asset-item"
                  onClick={() => {
                    onPick(it.url)
                    onClose()
                  }}
                  title={`${it.name} · ${Math.round(it.size / 1024)} KB`}
                >
                  <img src={it.url} alt={it.name} loading="lazy" />
                  <div className="name">{it.name}</div>
                  <button
                    className="icon-btn del"
                    title="从素材库删除"
                    onClick={(e) => {
                      e.stopPropagation()
                      remove(it.id)
                    }}
                  >
                    <Icon name="trash" size={12} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="hint">素材库还是空的：上传一张，或把设备图片的网址粘到上面导入。</div>
          )}
            </>
          )}
        </div>

        <div className="modal-foot">
          <button
            className="btn ghost"
            style={{ marginRight: 'auto' }}
            onClick={() => window.open(`${location.pathname}#/market`, '_blank')}
            title="在新标签页打开素材市场"
          >
            <Icon name="external" size={13} /> 去素材市场找图
          </button>
          <button className="btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
