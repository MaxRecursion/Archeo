import type { InputHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function Input({ className, icon, ...props }: InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode }) {
  const input = <input className={cn('ui-input', className)} {...props} />
  return icon ? <span className="ui-input-wrap">{icon}{input}</span> : input
}
