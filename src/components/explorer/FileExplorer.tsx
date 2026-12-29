import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import type { AnalysisResultData } from '@/lib/validation/schemas'

type SourceFile = AnalysisResultData['files'][number]
interface TreeFolder { name: string; path: string; folders: Map<string, TreeFolder>; files: SourceFile[] }

export function FileExplorer({ files, selectedPath, onSelect }: { files: SourceFile[]; selectedPath: string | null; onSelect: (path: string) => void }) {
  const [query, setQuery] = useState('')
  const tree = useMemo(() => buildTree(files), [files])
  const [expanded, setExpanded] = useState(() => new Set([...foldersToDepth(tree, 1), ...parentsOf(selectedPath)]))
  const [revealed, setRevealed] = useState(selectedPath)
  const treeRef = useRef<HTMLDivElement>(null)
  if (revealed !== selectedPath) {
    setRevealed(selectedPath)
    setExpanded(new Set([...expanded, ...parentsOf(selectedPath)]))
  }
  useEffect(() => { treeRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [selectedPath])

  const text = query.trim().toLowerCase()
  const shownTree = useMemo(() => text ? buildTree(files.filter((file) => file.path.toLowerCase().includes(text))) : tree, [files, text, tree])
  const toggle = (path: string) => setExpanded((current) => {
    const next = new Set(current)
    if (!next.delete(path)) next.add(path)
    return next
  })

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="treeitem"]')]
    const index = rows.indexOf(document.activeElement as HTMLElement)
    if (index < 0) return
    const row = rows[index]
    const open = row.getAttribute('aria-expanded')
    const level = Number(row.getAttribute('aria-level'))
    const parent = rows.slice(0, index).findLast((item) => Number(item.getAttribute('aria-level')) < level)
    if (event.key === 'ArrowDown') rows[index + 1]?.focus()
    else if (event.key === 'ArrowUp') rows[index - 1]?.focus()
    else if (event.key === 'Home') rows[0].focus()
    else if (event.key === 'End') rows.at(-1)?.focus()
    else if (event.key === 'ArrowRight') { if (open === 'false') row.click(); else if (open === 'true') rows[index + 1]?.focus() }
    else if (event.key === 'ArrowLeft') { if (open === 'true' && !text) row.click(); else parent?.focus() }
    else return
    event.preventDefault()
  }

  return <>
    <Input className="explorer-search" icon={<Search size={14} />} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a file" aria-label="Find a file" />
    <div className="file-tree" role="tree" aria-label="Repository files" ref={treeRef} onKeyDown={moveFocus}>
      <FolderRows folder={shownTree} depth={0} isOpen={(path) => Boolean(text) || expanded.has(path)} selectedPath={selectedPath} onToggle={toggle} onSelect={onSelect} />
    </div>
    {text && !shownTree.files.length && !shownTree.folders.size && <p className="panel-note">No files match “{query.trim()}”.</p>}
  </>
}

function FolderRows({ folder, depth, isOpen, selectedPath, onToggle, onSelect }: { folder: TreeFolder; depth: number; isOpen: (path: string) => boolean; selectedPath: string | null; onToggle: (path: string) => void; onSelect: (path: string) => void }) {
  const indent = { paddingLeft: 8 + depth * 14 }
  return <>
    {[...folder.folders.values()].map((child) => {
      const open = isOpen(child.path)
      return <div key={child.path} role="none">
        <button type="button" className="tree-row" style={indent} role="treeitem" aria-level={depth + 1} aria-expanded={open} onClick={() => onToggle(child.path)}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{open ? <FolderOpen size={14} /> : <Folder size={14} />}<span>{child.name}</span>
        </button>
        {open && <div role="group"><FolderRows folder={child} depth={depth + 1} isOpen={isOpen} selectedPath={selectedPath} onToggle={onToggle} onSelect={onSelect} /></div>}
      </div>
    })}
    {folder.files.map((file) => <button type="button" key={file.path} className="tree-row tree-file" style={indent} role="treeitem" aria-level={depth + 1} aria-label={file.path} title={file.path} aria-selected={selectedPath === file.path} onClick={() => onSelect(file.path)}>
      <FileCode2 size={14} /><span>{file.path.split('/').at(-1)}</span>
      {!file.analyzed && file.language !== 'JSON' && <small>Skipped</small>}
    </button>)}
  </>
}

function buildTree(files: SourceFile[]): TreeFolder {
  const root: TreeFolder = { name: '', path: '', folders: new Map(), files: [] }
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    let folder = root
    for (const part of file.path.split('/').slice(0, -1)) {
      let next = folder.folders.get(part)
      if (!next) { next = { name: part, path: folder.path ? `${folder.path}/${part}` : part, folders: new Map(), files: [] }; folder.folders.set(part, next) }
      folder = next
    }
    folder.files.push(file)
  }
  return root
}

function foldersToDepth(folder: TreeFolder, depth: number): string[] {
  return depth === 0 ? [] : [...folder.folders.values()].flatMap((child) => [child.path, ...foldersToDepth(child, depth - 1)])
}

function parentsOf(path: string | null): string[] {
  const parts = path?.split('/').slice(0, -1) ?? []
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'))
}
