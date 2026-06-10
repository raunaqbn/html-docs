import { useCallback, useEffect, useState } from 'react'
import type { VaultDocMeta, VaultInfo } from '../../shared/ipc-contract'
import { VaultPicker } from './screens/vault-picker'
import { Workspace } from './screens/workspace'

type AppState =
  | { phase: 'booting' }
  | { phase: 'no-vault' }
  | { phase: 'open'; vault: VaultInfo; docs: VaultDocMeta[] }

export function App() {
  const [state, setState] = useState<AppState>({ phase: 'booting' })

  const openVault = useCallback(async (path: string) => {
    const vault = await window.htmldocs.vault.open(path)
    const docs = await window.htmldocs.vault.listDocs()
    setState({ phase: 'open', vault, docs })
  }, [])

  // Boot: reopen the last vault if it still exists.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const settings = await window.htmldocs.settings.get()
      if (cancelled) return
      if (settings.lastVaultPath) {
        try {
          await openVault(settings.lastVaultPath)
          return
        } catch {
          // vault folder moved/deleted — fall through to the picker
        }
      }
      setState({ phase: 'no-vault' })
    })()
    return () => {
      cancelled = true
    }
  }, [openVault])

  useEffect(() => {
    return window.htmldocs.vault.onDocsListChanged((docs) => {
      setState((s) => (s.phase === 'open' ? { ...s, docs } : s))
    })
  }, [])

  if (state.phase === 'booting') {
    return <div className="flex h-screen items-center justify-center text-muted-foreground">Loading…</div>
  }

  if (state.phase === 'no-vault') {
    return (
      <VaultPicker
        onPick={async () => {
          const path = await window.htmldocs.vault.pick()
          if (path) await openVault(path)
        }}
      />
    )
  }

  return (
    <Workspace
      vault={state.vault}
      docs={state.docs}
      onSwitchVault={async () => {
        const path = await window.htmldocs.vault.pick()
        if (path) await openVault(path)
      }}
    />
  )
}
