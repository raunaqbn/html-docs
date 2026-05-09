'use client'

import { 
  Undo2, 
  Redo2, 
  Printer,
  SpellCheck,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Link2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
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
    <div className="flex items-center gap-0.5 px-3 py-1.5 border-b bg-[#f9fbfd]" style={{ borderColor: 'var(--border)' }}>
      {/* Undo/Redo */}
      <ToolbarButton onClick={onUndo} title="Undo (Ctrl+Z)">
        <Undo2 className="size-4" />
      </ToolbarButton>
      <ToolbarButton onClick={onRedo} title="Redo (Ctrl+Y)">
        <Redo2 className="size-4" />
      </ToolbarButton>
      <ToolbarButton onClick={onPrint} title="Print (Ctrl+P)">
        <Printer className="size-4" />
      </ToolbarButton>
      <ToolbarButton title="Spelling and grammar check">
        <SpellCheck className="size-4" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Zoom */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-gray-200 rounded transition-colors">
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

      <ToolbarDivider />

      {/* Heading styles */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-gray-200 rounded transition-colors min-w-[100px] justify-between">
            Normal text
            <ChevronDown className="size-3" />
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

      {/* Font family */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-1 px-2 py-1 text-sm hover:bg-gray-200 rounded transition-colors min-w-[80px] justify-between">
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

      <ToolbarDivider />

      {/* Font size */}
      <div className="flex items-center">
        <button 
          onClick={() => handleFormat('decreaseFontSize')}
          className="px-1.5 py-1 hover:bg-gray-200 rounded transition-colors text-sm"
        >
          −
        </button>
        <span className="px-2 py-1 text-sm min-w-[32px] text-center border rounded bg-white">
          11
        </span>
        <button 
          onClick={() => handleFormat('increaseFontSize')}
          className="px-1.5 py-1 hover:bg-gray-200 rounded transition-colors text-sm"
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
      <ToolbarButton onClick={() => handleFormat('strikethrough')} title="Strikethrough">
        <Strikethrough className="size-4" />
      </ToolbarButton>

      {/* Text color */}
      <ToolbarButton title="Text color">
        <div className="flex flex-col items-center">
          <span className="text-sm font-bold">A</span>
          <div className="w-4 h-1 bg-black -mt-0.5" />
        </div>
      </ToolbarButton>

      {/* Highlight color */}
      <ToolbarButton onClick={() => handleFormat('hiliteColor', '#ffff00')} title="Highlight color">
        <div className="flex flex-col items-center">
          <span className="text-sm font-bold px-0.5 bg-yellow-300">ab</span>
        </div>
      </ToolbarButton>

      <ToolbarDivider />

      {/* Link */}
      <ToolbarButton title="Insert link (Ctrl+K)">
        <Link2 className="size-4" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Alignment */}
      <ToolbarButton onClick={() => handleFormat('justifyLeft')} title="Align left">
        <AlignLeft className="size-4" />
      </ToolbarButton>
      <ToolbarButton onClick={() => handleFormat('justifyCenter')} title="Align center">
        <AlignCenter className="size-4" />
      </ToolbarButton>
      <ToolbarButton onClick={() => handleFormat('justifyRight')} title="Align right">
        <AlignRight className="size-4" />
      </ToolbarButton>
      <ToolbarButton onClick={() => handleFormat('justifyFull')} title="Justify">
        <AlignJustify className="size-4" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Lists */}
      <ToolbarButton onClick={() => handleFormat('insertUnorderedList')} title="Bulleted list">
        <List className="size-4" />
      </ToolbarButton>
      <ToolbarButton onClick={() => handleFormat('insertOrderedList')} title="Numbered list">
        <ListOrdered className="size-4" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Indentation */}
      <ToolbarButton onClick={() => handleFormat('outdent')} title="Decrease indent">
        <IndentDecrease className="size-4" />
      </ToolbarButton>
      <ToolbarButton onClick={() => handleFormat('indent')} title="Increase indent">
        <IndentIncrease className="size-4" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Clear formatting */}
      <ToolbarButton onClick={() => handleFormat('removeFormat')} title="Clear formatting">
        <RemoveFormatting className="size-4" />
      </ToolbarButton>
    </div>
  )
}

function ToolbarButton({ 
  children, 
  onClick, 
  title,
  active = false 
}: { 
  children: React.ReactNode
  onClick?: () => void
  title?: string
  active?: boolean
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded transition-colors ${
        active ? 'bg-blue-100 text-blue-700' : 'hover:bg-gray-200 text-gray-700'
      }`}
    >
      {children}
    </button>
  )
}

function ToolbarDivider() {
  return <div className="w-px h-5 bg-gray-300 mx-1.5" />
}
