import * as React from "react"
import { cn } from "../../lib/utils"
import { X } from "lucide-react"
import { createPortal } from "react-dom"

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  className?: string
}

export function Modal({ isOpen, onClose, title, children, className }: ModalProps) {
  if (!isOpen) return null

  // Portal to <body>: a transformed ancestor (e.g. a fade-in animation) would otherwise
  // make "fixed" position relative to that ancestor instead of the viewport.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-md p-4 animate-fade-in">
      <div className={cn("relative w-full max-w-lg rounded-3xl bg-surface p-7 shadow-2xl animate-pop", className)}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold tracking-[-0.02em]">{title}</h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </button>
        </div>
        <div>{children}</div>
      </div>
    </div>,
    document.body
  )
}
