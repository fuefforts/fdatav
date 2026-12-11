import type { NodeKind } from '../types'

const PATHS: Record<string, string> = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h4"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:
    '<path d="M3 3l18 18"/><path d="M10.6 5.2A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-3.2 4.2"/><path d="M6.6 6.6A17.6 17.6 0 0 0 2 12s3.6 7 10 7c1.6 0 3-.4 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M15 9V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h4"/>',
  play: '<path d="M7 4.5v15l13-7.5z"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M8 21v-8h8v8"/><path d="M8 3v5h7"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  magnet: '<path d="M6 3v9a6 6 0 0 0 12 0V3h-4v9a2 2 0 0 1-4 0V3z"/><path d="M6 7h4M14 7h4"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  zoomIn: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5M11 8v6M8 11h6"/>',
  zoomOut: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5M8 11h6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  shapes: '<rect x="3" y="12" width="8" height="8" rx="1.5"/><circle cx="16.5" cy="7.5" r="4.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  database:
    '<ellipse cx="12" cy="5.5" rx="8" ry="3.2"/><path d="M4 5.5v6c0 1.8 3.6 3.2 8 3.2s8-1.4 8-3.2v-6"/><path d="M4 11.5v6c0 1.8 3.6 3.2 8 3.2s8-1.4 8-3.2v-6"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.8"/><path d="m21 15-5-5L5 21"/>',
  type: '<path d="M4 6V4h16v2M12 4v16M9 20h6"/>',
  refresh: '<path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1"/><path d="M21 4v5h-5"/>',
  fullscreen: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
  code: '<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>',
  settings:
    '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  check: '<path d="m5 13 4 4L19 7"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  alignLeft: '<path d="M4 6h16M4 12h9M4 18h13"/>',
  alignCenter: '<path d="M4 6h16M7.5 12h9M5.5 18h13"/>',
  alignRight: '<path d="M4 6h16M11 12h9M7 18h13"/>',
  alignTop: '<path d="M6 4v16M12 4v9M18 4v13"/>',
  alignVCenter: '<path d="M6 4v16M12 7.5v9M18 5.5v13"/>',
  alignBottom: '<path d="M6 4v16M12 11v9M18 7v13"/>',
  distributeH: '<path d="M4 4v16M20 4v16M12 6v12"/>',
  distributeV: '<path d="M4 4h16M4 20h16M6 12h12"/>',
  front: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  back: '<rect x="4" y="4" width="12" height="12" rx="1.5"/><path d="M8 16v3a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-3"/>',
  group: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M13 3h6a2 2 0 0 1 2 2v4M11 21H5a2 2 0 0 1-2-2v-4"/>',
  ungroup: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="3" y="15" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
}

export function Icon({
  name,
  size = 16,
  className,
  strokeWidth = 1.8,
}: {
  name: keyof typeof PATHS | string
  size?: number
  className?: string
  strokeWidth?: number
}) {
  const html = PATHS[name] || PATHS.shapes
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

const KIND_ICONS: Record<NodeKind, string> = {
  rect: '<rect x="3.5" y="5" width="17" height="14" rx="2"/>',
  ellipse: '<circle cx="12" cy="12" r="8"/>',
  line: '<path d="M4 18 20 6"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m20 16-5-5L5 20"/>',
  group: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M14 4h6M4 14v6"/>',
  kpi: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15h5M7 11h8M16 15h2"/>',
  barChart: '<path d="M4 20V9M10 20V4M16 20v-7M22 20V6"/>',
  lineChart: '<path d="M3 17l5-6 4 3 4-7 5 4"/><path d="M3 21h18"/>',
  pieChart: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M12 3v9h9"/>',
  radarChart: '<path d="m12 3 8 6-3 10H7L4 9z"/><path d="M12 8l4 3-1.5 5h-5L8 11z"/>',
  gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-5"/><circle cx="12" cy="17" r="1.6"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11M3 15h18"/>',
  progress: '<rect x="3" y="7" width="18" height="3" rx="1.5"/><rect x="3" y="14" width="11" height="3" rx="1.5"/>',
  ticker: '<path d="M4 6h16M4 11h11M4 16h14M4 21h8"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  deco: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 8V5a2 2 0 0 1 2-2h3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3"/>',
  topology:
    '<circle cx="5" cy="6" r="2.3"/><circle cx="19" cy="6" r="2.3"/><circle cx="12" cy="18" r="2.5"/><path d="M7.3 6h9.4M6 8.1 10.9 15.9M18 8.1 13.1 15.9"/>',
  funnel: '<path d="M3.5 4h17l-6.6 7.8V19l-3.8 1.6v-8.8z"/>',
  liquid:
    '<circle cx="12" cy="12" r="8.5"/><path d="M4 13.4c2.5-1.5 4.4 1.5 6.9 0s4.4 1.5 6.9 0"/><path d="M4 17c2.3-1.4 4.2 1.4 6.6 0s4.2 1.4 6.6 0"/>',
  flip: '<rect x="3" y="5" width="5.6" height="14" rx="1.3"/><rect x="9.4" y="5" width="5.6" height="14" rx="1.3"/><rect x="15.8" y="5" width="5.6" height="14" rx="1.3"/><path d="M3 12h5.6M9.4 12h5.6M15.8 12h5.6"/>',
  scatter:
    '<circle cx="7.5" cy="15" r="2.6"/><circle cx="13" cy="8" r="2"/><circle cx="18" cy="14" r="3"/><path d="M3 20.5h18M3 20.5V4"/>',
  wordCloud: '<path d="M4 8h5.5M4 12h8M4 16h6"/><path d="M13.5 6.5h6M13 10.5h7M14.5 14.5h5.5M9 20h6"/>',
  statusLight: '<circle cx="6" cy="7" r="2"/><circle cx="6" cy="17" r="2"/><path d="M11 7h9M11 17h9"/>',
  scene2d:
    '<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M2.5 9h19"/><path d="M7 13.5h4.5M7 16.5h7"/><path d="M15.5 13.5h1.5"/>',
}

export function KindIcon({ kind, size = 14, strokeWidth = 1.7 }: { kind: NodeKind; size?: number; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: KIND_ICONS[kind] || KIND_ICONS.rect }}
    />
  )
}
