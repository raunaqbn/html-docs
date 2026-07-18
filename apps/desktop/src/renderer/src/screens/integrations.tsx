import { useEffect, useState } from 'react'
import { ExternalLink, Plus, RefreshCw, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react'
import type { PluginInfo, PullRequestInfo, ScheduledTask } from '../../../shared/ipc-contract'

function Screen({ eyebrow, title, children }: { eyebrow: string; title: string; children: React.ReactNode }) {
  return <div className="h-full overflow-y-auto bg-paper"><div className="titlebar-drag mx-auto max-w-3xl px-8 pb-12 pt-10"><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-clay">{eyebrow}</p><h1 className="mt-1 font-display text-[28px] font-normal text-ink">{title}</h1>{children}</div></div>
}

export function PullRequestsScreen() {
  const [data, setData] = useState<{ available: boolean; message: string; pullRequests: PullRequestInfo[] } | null>(null)
  const [form, setForm] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [base, setBase] = useState('main')
  const [draft, setDraft] = useState(true)
  const [notice, setNotice] = useState('')
  const refresh = () => void window.htmldocs.integrations.pullRequests().then(setData)
  useEffect(refresh, [])
  const submit = async () => {
    const result = await window.htmldocs.integrations.createPullRequest({ title, body, base, draft })
    setNotice(result.ok ? `Created ${result.url ?? 'pull request'}` : result.message)
    if (result.ok) { setForm(false); refresh() }
  }
  return <Screen eyebrow="Version control" title="Pull requests">
    <div className="mt-5 flex items-center gap-2"><button onClick={() => setForm((v) => !v)} className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-foreground"><Plus size={13} className="mr-1 inline" /> New pull request</button><button title="Refresh pull requests" onClick={refresh} className="rounded-md border border-hairline p-1.5 text-ink-3 hover:bg-surface"><RefreshCw size={13} /></button></div>
    {form && <div className="mt-4 rounded-lg border border-hairline bg-card p-3"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pull request title" className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-clay" /><textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Describe the change" className="mt-2 h-24 w-full resize-none rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-clay" /><div className="mt-2 flex items-center gap-2"><label className="text-xs text-ink-3">Base <input value={base} onChange={(e) => setBase(e.target.value)} className="ml-1 w-20 rounded border border-hairline bg-surface px-1.5 py-1 text-ink" /></label><label className="flex items-center gap-1 text-xs text-ink-2"><input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} /> Draft</label><span className="flex-1" /><button onClick={() => setForm(false)} className="px-2 py-1 text-xs text-ink-3">Cancel</button><button disabled={!title.trim()} onClick={() => void submit()} className="rounded-md bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground disabled:opacity-40">Create</button></div></div>}
    {notice && <p className="mt-3 rounded-md bg-moss-soft px-3 py-2 text-xs text-moss">{notice}</p>}
    {data && !data.available && <p className="mt-5 rounded-lg border border-clay/25 bg-clay-soft p-3 text-xs text-clay">GitHub CLI needs to be installed and authenticated to use pull requests. {data.message}</p>}
    <div className="mt-5 divide-y divide-hairline rounded-lg border border-hairline bg-card">{data?.pullRequests.length ? data.pullRequests.map((pr) => <a key={pr.number} href={pr.url} onClick={(e) => { e.preventDefault(); window.open(pr.url) }} className="flex items-center gap-3 px-4 py-3 hover:bg-surface"><span className="font-mono text-xs text-ink-3">#{pr.number}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{pr.title}</span><span className="text-[11px] text-ink-3">{pr.head} → {pr.base} · {pr.author}{pr.isDraft ? ' · draft' : ''}</span></span><ExternalLink size={13} className="text-ink-3" /></a>) : <p className="px-4 py-8 text-center text-sm text-ink-3">{data ? 'No open pull requests.' : 'Loading pull requests…'}</p>}</div>
  </Screen>
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function ScheduledScreen() {
  const [tasks, setTasks] = useState<ScheduledTask[]>([])
  const [goal, setGoal] = useState('')
  const [time, setTime] = useState('09:00')
  const [days, setDays] = useState<number[]>([])
  const save = (next: ScheduledTask[]) => { setTasks(next); void window.htmldocs.integrations.saveSchedules(next) }
  useEffect(() => { void window.htmldocs.integrations.schedules().then(setTasks) }, [])
  const add = () => { if (!goal.trim()) return; save([...tasks, { id: crypto.randomUUID(), title: goal.trim().slice(0, 56), goal: goal.trim(), time, days, enabled: true }]); setGoal('') }
  return <Screen eyebrow="Automation" title="Scheduled tasks"><p className="mt-2 text-sm text-ink-3">Tasks run while HTML Docs is open, start with a plan, and remain under your project’s task history.</p><div className="mt-5 rounded-lg border border-hairline bg-card p-3"><input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="What should the agent work on?" className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-clay" /><div className="mt-2 flex flex-wrap items-center gap-2"><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="rounded border border-hairline bg-surface px-2 py-1 text-xs" />{DAYS.map((day, index) => <button key={day} onClick={() => setDays((current) => current.includes(index) ? current.filter((v) => v !== index) : [...current, index])} className={`rounded px-2 py-1 text-[11px] font-semibold ${days.includes(index) ? 'bg-ink text-paper' : 'bg-surface text-ink-3'}`}>{day}</button>)}<span className="flex-1" /><button onClick={add} disabled={!goal.trim()} className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-foreground disabled:opacity-40">Schedule task</button></div><p className="mt-2 text-[10px] text-ink-3">Choose no days to run every day.</p></div><div className="mt-5 divide-y divide-hairline rounded-lg border border-hairline bg-card">{tasks.length ? tasks.map((task) => <div key={task.id} className="flex items-center gap-3 px-4 py-3"><button title={task.enabled ? 'Pause task' : 'Resume task'} onClick={() => save(tasks.map((t) => t.id === task.id ? { ...t, enabled: !t.enabled } : t))} className={task.enabled ? 'text-moss' : 'text-ink-3'}>{task.enabled ? <ToggleRight size={22} /> : <ToggleLeft size={22} />}</button><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{task.title}</span><span className="text-[11px] text-ink-3">{task.time} · {task.days.length ? task.days.map((d) => DAYS[d]).join(', ') : 'every day'}{task.lastRunOn ? ` · last run ${task.lastRunOn}` : ''}</span></span><button title="Delete scheduled task" onClick={() => save(tasks.filter((t) => t.id !== task.id))} className="text-ink-3 hover:text-clay"><Trash2 size={14} /></button></div>) : <p className="px-4 py-8 text-center text-sm text-ink-3">No scheduled tasks yet.</p>}</div></Screen>
}

export function PluginsScreen() {
  const [data, setData] = useState<{ available: boolean; message: string; plugins: PluginInfo[] } | null>(null)
  const [plugin, setPlugin] = useState('')
  const [message, setMessage] = useState('')
  const refresh = () => void window.htmldocs.integrations.plugins().then(setData)
  useEffect(refresh, [])
  const install = async () => { const result = await window.htmldocs.integrations.installPlugin(plugin.trim()); setMessage(result.message); if (result.ok) { setPlugin(''); refresh() } }
  const toggle = async (item: PluginInfo) => { const result = await window.htmldocs.integrations.setPluginEnabled(item.id, !item.enabled); setMessage(result.message); if (result.ok) refresh() }
  return <Screen eyebrow="Extensions" title="Plugins"><p className="mt-2 text-sm text-ink-3">Manage Claude Code plugins used by tasks in this desktop app.</p><div className="mt-5 flex gap-2"><input value={plugin} onChange={(e) => setPlugin(e.target.value)} placeholder="plugin@marketplace" className="min-w-0 flex-1 rounded-md border border-hairline bg-card px-3 py-2 text-sm outline-none focus:border-clay" /><button disabled={!plugin.trim()} onClick={() => void install()} className="rounded-md bg-accent px-3 text-xs font-semibold text-accent-foreground disabled:opacity-40">Install</button><button title="Refresh plugins" onClick={refresh} className="rounded-md border border-hairline px-2 text-ink-3"><RefreshCw size={13} /></button></div>{message && <p className="mt-3 rounded-md bg-surface px-3 py-2 text-xs text-ink-2">{message}</p>}{data && !data.available && <p className="mt-4 rounded-lg border border-clay/25 bg-clay-soft p-3 text-xs text-clay">{data.message}</p>}<div className="mt-5 divide-y divide-hairline rounded-lg border border-hairline bg-card">{data?.plugins.length ? data.plugins.map((item) => <div key={item.id} className="flex items-center gap-3 px-4 py-3"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{item.id}</span><span className="text-[11px] text-ink-3">{item.version || 'version unknown'} · {item.scope}</span></span><button onClick={() => void toggle(item)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${item.enabled ? 'bg-moss-soft text-moss' : 'bg-surface text-ink-3'}`}>{item.enabled ? 'Enabled' : 'Disabled'}</button></div>) : <p className="px-4 py-8 text-center text-sm text-ink-3">{data ? 'No plugins installed.' : 'Loading plugins…'}</p>}</div></Screen>
}
