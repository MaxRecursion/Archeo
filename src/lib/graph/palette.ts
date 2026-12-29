export type GraphTheme = 'light' | 'dark'

interface NodePalette { border: string; fill: string; text: string }
interface GraphPalette {
  canvas: string
  ink: string
  muted: string
  primary: string
  edge: string
  unresolved: string
  dots: string
  minimapMask: string
  minimapNodes: Record<string, string>
  nodes: Record<string, NodePalette>
}

/** The repository root is a folder too. Blue is kept for the current selection. */
export const graphPalettes: Record<GraphTheme, GraphPalette> = {
  light: {
    canvas: '#fbfaf7', ink: '#1c1c1e', muted: '#555a6a', primary: '#0000ee', edge: '#8d8a82', unresolved: '#b9713c', dots: '#d4d1c7',
    minimapMask: 'rgba(251, 250, 247, 0.75)',
    minimapNodes: { project: '#bca6df', module: '#bca6df', file: '#8bbca0', package: '#e6c84e', unresolved: '#a65b25' },
    nodes: {
      project: { border: '#c7b8e0', fill: '#f0eafa', text: '#6450a2' },
      module: { border: '#c7b8e0', fill: '#f0eafa', text: '#6450a2' },
      file: { border: '#b5d1be', fill: '#e6f3eb', text: '#17623f' },
      package: { border: '#e5d182', fill: '#fff6cc', text: '#785a04' },
      unresolved: { border: '#e6b995', fill: '#fff0e5', text: '#9b4d1b' },
    },
  },
  dark: {
    canvas: '#15151a', ink: '#f4f4f7', muted: '#b5b5c5', primary: '#aaaaff', edge: '#858592', unresolved: '#f0b27a', dots: '#41414d',
    minimapMask: 'rgba(21, 21, 26, 0.75)',
    minimapNodes: { project: '#d4b8f4', module: '#d4b8f4', file: '#9bdbb0', package: '#eed17b', unresolved: '#f0b27a' },
    nodes: {
      project: { border: '#715b8d', fill: '#30283d', text: '#d4b8f4' },
      module: { border: '#715b8d', fill: '#30283d', text: '#d4b8f4' },
      file: { border: '#45765b', fill: '#1d352c', text: '#9bdbb0' },
      package: { border: '#806e35', fill: '#3b331d', text: '#eed17b' },
      unresolved: { border: '#956543', fill: '#3c2b23', text: '#f0b27a' },
    },
  },
}
