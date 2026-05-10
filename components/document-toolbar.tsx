'use client'

import { 
  Undo2, 
  Redo2, 
  Printer,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Link2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  IndentIncrease,
  IndentDecrease,
  RemoveFormatting,
  ChevronDown
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface DocumentToolbarProps {
  onUndo?: () => void
  onRedo?: () => void
  onPrint?: () => void
}

export function DocumentToolbar({ onUndo, onRedo, onPrint }: DocumentToolbarProps) {
  const handleFormat = (command: string, value?: string) => {
    document.execCommand(command, false, value)
  }

  return (
    <div className="overflow-x-auto scrollbar-hide">
      <div className="flex items-center gap-0.5 px-2 sm:px-3 py-1.5 border-b border-border bg-muted min-w-max">
        {/* Undo/Redo */}
        <ToolbarButton onClick={onUndo} title="Undo (Ctrl+Z)">
          <Undo2 className="size-4" />
        </ToolbarButton>
        <ToolbarButton onClick={onRedo} title="Redo (Ctrl+Y)">
          <Redo2 className="size-4" />
        </ToolbarButton>
        <ToolbarButton onClick={onPrint} title="Print (Ctrl+P)" className="hidden sm:flex">
          <Printer className="size-4" />
        </ToolbarButton>

        <ToolbarDivider />

        {/* Zoom - hidden on mobile */}
        <div className="hidden sm:block">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-secondary rounded transition-colors text-foreground">
                100%
                <ChevronDown className="size-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem>50%</DropdownMenuItem>
              <DropdownMenuItem>75%</DropdownMenuItem>
              <DropdownMenuItem>90%</DropdownMenuItem>
              <DropdownMenuItem>100%</DropdownMenuItem>
              <DropdownMenuItem>125%</DropdownMenuItem>
              <DropdownMenuItem>150%</DropdownMenuItem>
              <DropdownMenuItem>200%</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <ToolbarDivider className="hidden sm:block" />

        {/* Heading styles */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-secondary rounded transition-colors min-w-[80px] sm:min-w-[100px] justify-between text-foreground">
              <span className="truncate">Normal text</span>
              <ChevronDown className="size-3 shrink-0" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onClick={() => handleFormat('formatBlock', 'p')}>
              Normal text
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleFormat('formatBlock', 'h1')}>
              <span className="text-2xl font-bold">Heading 1</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleFormat('formatBlock', 'h2')}>
              <span className="text-xl font-bold">Heading 2</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleFormat('formatBlock', 'h3')}>
              <span className="text-lg font-bold">Heading 3</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <ToolbarDivider />

        {/* Font family - hidden on mobile */}
        <div className="hidden md:block">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-secondary rounded transition-colors min-w-[80px] justify-between text-foreground">
                Arial
                <ChevronDown className="size-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => handleFormat('fontName', 'Arial')}>
                <span style={{ fontFamily: 'Arial' }}>Arial</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleFormat('fontName', 'Times New Roman')}>
                <span style={{ fontFamily: 'Times New Roman' }}>Times New Roman</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleFormat('fontName', 'Georgia')}>
                <span style={{ fontFamily: 'Georgia' }}>Georgia</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleFormat('fontName', 'Courier New')}>
                <span style={{ fontFamily: 'Courier New' }}>Courier New</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <ToolbarDivider className="hidden md:block" />

        {/* Font size */}
        <div className="flex items-center">
          <button 
            onClick={() => handleFormat('decreaseFontSize')}
            className="px-1.5 py-1 hover:bg-secondary rounded transition-colors text-sm text-foreground"
          >
            −
          </button>
          <span className="px-2 py-1 text-sm min-w-[32px] text-center border border-border rounded bg-card text-foreground">
            11
          </span>
          <button 
            onClick={() => handleFormat('increaseFontSize')}
            className="px-1.5 py-1 hover:bg-secondary rounded transition-colors text-sm text-foreground"
          >
            +
          </button>
        </div>

        <ToolbarDivider />

        {/* Text formatting */}
        <ToolbarButton onClick={() => handleFormat('bold')} title="Bold (Ctrl+B)">
          <Bold className="size-4" />
        </ToolbarButton>
        <ToolbarButton onClick={() => handleFormat('italic')} title="Italic (Ctrl+I)">
          <Italic className="size-4" />
        </ToolbarButton>
        <ToolbarButton onClick={() => handleFormat('underline')} title="Underline (Ctrl+U)">
          <Underline className="size-4" />
        </ToolbarButton>
        <ToolbarButton onClick={() => handleFormat('strikethrough')} title="Strikethrough" className="hidden sm:flex">
          <Strikethrough className="size-4" />
        </ToolbarButton>

        {/* Text color */}
        <ToolbarButton title="Text color" className="hidden sm:flex">
          <div className="flex flex-col items-center">
            <span className="text-sm font-bold">A</span>
            <div className="w-4 h-1 bg-foreground -mt-0.5" />
          </div>
        </ToolbarButton>

        {/* Highlight color */}
        <ToolbarButton onClick={() => handleFormat('hiliteColor', '#f4e9d4')} title="Highlight color">
          <div className="flex flex-col items-center">
            <span className="text-sm font-bold px-0.5 bg-[#f4e9d4] text-foreground">ab</span>
          </div>
        </ToolbarButton>

        <ToolbarDivider />

        {/* Link */}
        <ToolbarButton title="Insert link (Ctrl+K)">
          <Link2 className="size-4" />
        </ToolbarButton>

        <ToolbarDivider className="hidden sm:block" />

        {/* Alignment - hidden on mobile */}
        <div className="hidden sm:flex items-center gap-0.5">
          <ToolbarButton onClick={() => handleFormat('justifyLeft')} title="Align left">
            <AlignLeft className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('justifyCenter')} title="Align center">
            <AlignCenter className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('justifyRight')} title="Align right">
            <AlignRight className="size-4" />
          </ToolbarButton>
        </div>

        <ToolbarDivider className="hidden sm:block" />

        {/* Lists */}
        <ToolbarButton onClick={() => handleFormat('insertUnorderedList')} title="Bulleted list">
          <List className="size-4" />
        </ToolbarButton>
        <ToolbarButton onClick={() => handleFormat('insertOrderedList')} title="Numbered list">
          <ListOrdered className="size-4" />
        </ToolbarButton>

        <ToolbarDivider className="hidden sm:block" />

        {/* Indentation - hidden on mobile */}
        <div className="hidden sm:flex items-center gap-0.5">
          <ToolbarButton onClick={() => handleFormat('outdent')} title="Decrease indent">
            <IndentDecrease className="size-4" />
          </ToolbarButton>
          <ToolbarButton onClick={() => handleFormat('indent')} title="Increase indent">
            <IndentIncrease className="size-4" />
          </ToolbarButton>
        </div>

        <ToolbarDivider className="hidden sm:block" />

        {/* Clear formatting */}
        <ToolbarButton onClick={() => handleFormat('removeFormat')} title="Clear formatting" className="hidden sm:flex">
          <RemoveFormatting className="size-4" />
        </ToolbarButton>
      </div>
    </div>
  )
}

function ToolbarButton({ 
  children, 
  onClick, 
  title,
  active = false,
  className = ''
}: { 
  children: React.ReactNode
  onClick?: () => void
  title?: string
  active?: boolean
  className?: string
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded transition-colors flex items-center justify-center ${
        active ? 'bg-accent-soft text-accent' : 'hover:bg-secondary text-muted-foreground hover:text-foreground'
      } ${className}`}
    >
      {children}
    </button>
  )
}

function ToolbarDivider({ className = '' }: { className?: string }) {
  return <div className={`w-px h-5 bg-border mx-1 shrink-0 ${className}`} />
}
