export const REGION_INLINE_MARK_TYPES = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
  'highlight',
  'textStyle',
] as const

export type RegionInlineMarkType = (typeof REGION_INLINE_MARK_TYPES)[number]

export interface RegionInlineMark {
  type: RegionInlineMarkType
  attrs?: {
    href?: string
    color?: string
    backgroundColor?: string
    fontFamily?: string
    fontSize?: string
  }
}

export interface RegionSetMarks {
  type: 'set_marks'
  regionKey: string
  from: number
  to: number
  expectedText?: string
  add?: RegionInlineMark[]
  remove?: RegionInlineMarkType[]
}

export interface RegionReplaceText {
  type: 'replace_text'
  regionKey: string
  from: number
  to: number
  text: string
  expectedText?: string
}

export interface RegionSetBlockType {
  type: 'set_block_type'
  regionKey: string
  blockType:
    | 'text'
    | 'h1'
    | 'h2'
    | 'h3'
    | 'bullet'
    | 'numbered'
    | 'quote'
    | 'callout'
    | 'todo'
    | 'code'
}

export interface RegionSetBlockStyle {
  type: 'set_block_style'
  regionKey: string
  style: {
    textAlign?: 'left' | 'center' | 'right' | 'justify' | null
    indentPx?: number | null
    lineHeight?: '1' | '1.15' | '1.5' | '2' | null
    color?: string | null
    backgroundColor?: string | null
  }
}

export type RegionCommand =
  | RegionSetMarks
  | RegionReplaceText
  | RegionSetBlockType
  | RegionSetBlockStyle

export interface RegionCommandConflict {
  commandIndex: number
  regionKey: string
  reason: 'missing_target' | 'changed_content' | 'invalid'
  message: string
}
