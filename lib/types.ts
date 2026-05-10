export interface Document {
  id: string
  owner_id: string | null
  title: string
  html_content: string
  visibility: 'private' | 'unlisted' | 'public'
  share_token: string | null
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
  html_content: string
  created_by: string | null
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
