import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/features/theme/ThemeContext'

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  const label = `Switch to ${theme === 'light' ? 'dark' : 'light'} mode`
  return <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label={label} title={label}>
    {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
  </Button>
}
