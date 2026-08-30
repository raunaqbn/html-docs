import { Building2, CreditCard, KeyRound, Plug } from 'lucide-react'

export const SETTINGS_ITEMS = [
  { href: '/settings/workspaces', label: 'Workspaces', icon: Building2 },
  { href: '/settings/api-keys', label: 'API keys', icon: KeyRound },
  { href: '/settings/integrations', label: 'Integrations', icon: Plug },
  { href: '/settings/billing', label: 'Billing', icon: CreditCard },
] as const
