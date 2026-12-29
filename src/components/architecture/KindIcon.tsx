import { FileCode2, Folder, FolderGit2, Package, TriangleAlert } from 'lucide-react'
import { useTheme } from '@/features/theme/ThemeContext'
import { graphPalettes } from '@/lib/graph/palette'

const icons = { project: FolderGit2, module: Folder, file: FileCode2, package: Package, unresolved: TriangleAlert }

export function KindIcon({ kind }: { kind: string }) {
  const { theme } = useTheme()
  const Icon = icons[kind as keyof typeof icons] ?? TriangleAlert
  return <Icon size={14} color={graphPalettes[theme].nodes[kind]?.text} aria-hidden="true" />
}
