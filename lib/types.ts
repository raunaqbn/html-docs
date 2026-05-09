export interface Document {
  id: string
  owner_id: string
  title: string
  shell_html: string
  created_at: string
  updated_at: string
}

export interface EditableRegion {
  id: string
  document_id: string
  region_key: string
  content: string
  created_at: string
  updated_at: string
}

export interface DocumentCollaborator {
  id: string
  document_id: string
  user_id: string
  role: 'viewer' | 'editor' | 'admin'
  created_at: string
}

export interface DocumentVersion {
  id: string
  document_id: string
  version_number: number
  snapshot: {
    shell_html: string
    regions: Record<string, string>
  }
  created_by: string
  created_at: string
}

export interface DocumentWithRegions extends Document {
  regions: EditableRegion[]
}

export interface User {
  id: string
  email: string
  name?: string
}
