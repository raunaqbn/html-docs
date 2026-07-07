export function VaultPicker({ onPick }: { onPick: () => void }) {
  return (
    <div className="titlebar-drag flex h-screen flex-col items-center justify-center gap-6">
      <div className="text-center">
        <h1 className="font-serif text-3xl font-semibold">HTML Docs</h1>
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
          Pick a folder to use as your vault. Every .html file inside becomes
          an editable document — plain files you own, like Obsidian.
        </p>
      </div>
      <button
        onClick={onPick}
        className="rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground shadow-sm hover:opacity-90"
      >
        Choose vault folder
      </button>
    </div>
  )
}
