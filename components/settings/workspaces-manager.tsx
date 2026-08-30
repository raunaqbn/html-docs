'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  ChevronDown,
  Clipboard,
  ExternalLink,
  FileKey2,
  Globe2,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  addWorkspaceDomain,
  addWorkspaceMember,
  completeWorkspaceOnboarding,
  createWorkspace,
  getWorkspaceSettingsData,
  removeWorkspaceMember,
  saveWorkspaceSsoConfiguration,
  setWorkspaceDomainAutoJoin,
  updateWorkspaceMemberRole,
  updateWorkspacePolicies,
  verifyWorkspaceDomain,
} from '@/lib/actions/workspaces'
import type {
  ExternalSharingPolicy,
  PublicLinkPolicy,
  Workspace,
  WorkspaceDomain,
  WorkspaceMember,
  WorkspaceSettingsData,
} from '@/lib/workspace-types'

interface WorkspacesManagerProps {
  initialWorkspaces: Workspace[]
  canCreate: boolean
}

const emptyData: WorkspaceSettingsData = {
  members: [],
  domains: [],
  audit: [],
  externalShares: [],
}

const WORKSPACE_DATA_TTL_MS = 5 * 60_000
const workspaceDataCache = new Map<
  string,
  { data: WorkspaceSettingsData; expiresAt: number }
>()
const workspaceDataRequests = new Map<
  string,
  Promise<WorkspaceSettingsData>
>()

function loadWorkspaceData(
  workspaceId: string,
  force = false,
): Promise<WorkspaceSettingsData> {
  const cached = workspaceDataCache.get(workspaceId)
  if (!force && cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.data)
  }

  const pending = workspaceDataRequests.get(workspaceId)
  if (pending) return pending

  const request = getWorkspaceSettingsData(workspaceId)
    .then((data) => {
      workspaceDataCache.set(workspaceId, {
        data,
        expiresAt: Date.now() + WORKSPACE_DATA_TTL_MS,
      })
      return data
    })
    .finally(() => workspaceDataRequests.delete(workspaceId))
  workspaceDataRequests.set(workspaceId, request)
  return request
}

export function preloadWorkspaceSettings(workspaceId: string) {
  return loadWorkspaceData(workspaceId)
}

export function WorkspacesManager({
  initialWorkspaces,
  canCreate,
}: WorkspacesManagerProps) {
  const [workspaces, setWorkspaces] = useState(initialWorkspaces)
  const [selectedId, setSelectedId] = useState(initialWorkspaces[0]?.id ?? null)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)

  const selected = workspaces.find((workspace) => workspace.id === selectedId) ?? null

  async function handleCreate() {
    if (!name.trim()) {
      toast.error('Give the workspace a company name.')
      return
    }
    setCreating(true)
    try {
      const workspace = await createWorkspace(name.trim())
      setWorkspaces((current) => [...current, workspace])
      setSelectedId(workspace.id)
      setName('')
      toast.success(`${workspace.name} is ready to configure`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create workspace')
    } finally {
      setCreating(false)
    }
  }

  if (!selected) {
    return (
      <section className="grid gap-10 border-y border-border py-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <div className="flex size-11 items-center justify-center rounded-xl bg-accent-soft">
            <Building2 className="size-5" />
          </div>
          <h2 className="mt-5 font-serif text-3xl font-semibold tracking-[-0.02em]">
            Create your company workspace
          </h2>
          <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
            Start with the company boundary. You’ll configure employee access,
            sharing rules, a verified domain, and SSO next.
          </p>
          <ul className="mt-6 space-y-3 text-sm">
            {[
              'Personal documents stay separate',
              'Admins control external sharing',
              'Employees join by invitation, verified domain, or SSO',
            ].map((item) => (
              <li key={item} className="flex items-center gap-2">
                <Check className="size-4" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="self-center rounded-2xl bg-card p-6 shadow-[0_18px_55px_rgba(21,21,19,0.09)] sm:p-8">
          {canCreate ? (
            <>
              <label className="text-sm font-semibold" htmlFor="workspace-name">
                Company or workspace name
              </label>
              <Input
                id="workspace-name"
                className="mt-2 h-11"
                placeholder="Acme, Inc."
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => event.key === 'Enter' && handleCreate()}
                autoFocus
              />
              <Button
                className="mt-4 h-11 w-full"
                onClick={handleCreate}
                disabled={creating}
              >
                {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                {creating ? 'Creating workspace…' : 'Create workspace'}
              </Button>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                You become the recovery owner and can add other administrators.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold">A team plan is required</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Pro includes shared workspaces. Enterprise adds governed
                sharing, SSO onboarding, and a guided rollout.
              </p>
              <Button asChild className="mt-5 w-full">
                <Link href="/enterprise#contact">Plan an enterprise rollout</Link>
              </Button>
              <Button asChild variant="outline" className="mt-2 w-full">
                <Link href="/pricing">Compare plans</Link>
              </Button>
            </>
          )}
        </div>
      </section>
    )
  }

  return (
    <div>
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="relative">
          <select
            value={selected.id}
            onChange={(event) => setSelectedId(event.target.value)}
            className="h-11 min-w-64 appearance-none rounded-lg border border-border bg-card pl-4 pr-10 text-sm font-semibold outline-none focus:ring-2 focus:ring-citron-signal"
            aria-label="Active workspace"
          >
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-3.5 size-4 text-muted-foreground" />
        </div>
        <Button asChild variant="outline">
          <Link href={`/workspaces/${selected.slug}`}>
            Open workspace
            <ExternalLink className="size-4" />
          </Link>
        </Button>
      </div>
      <WorkspaceConsole
        key={selected.id}
        workspace={selected}
        onWorkspaceChange={(updated) =>
          setWorkspaces((current) =>
            current.map((workspace) => (workspace.id === updated.id ? updated : workspace)),
          )
        }
      />
    </div>
  )
}

export function WorkspaceSettingsPanel({
  workspace,
  initialMembers,
  onWorkspaceChange,
}: {
  workspace: Workspace
  initialMembers: WorkspaceMember[]
  onWorkspaceChange: (workspace: Workspace) => void
}) {
  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-8 sm:px-8 sm:py-10">
      <header className="mb-8 border-b border-border pb-7">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Building2 className="size-4" />
          {workspace.name}
        </div>
        <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.025em]">
          Members &amp; settings
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          Manage people, sharing controls, company domains, and sign-on without
          leaving this workspace.
        </p>
      </header>
      <WorkspaceConsole
        workspace={workspace}
        initialMembers={initialMembers}
        onWorkspaceChange={onWorkspaceChange}
      />
    </section>
  )
}

function WorkspaceConsole({
  workspace,
  onWorkspaceChange,
  initialMembers,
}: {
  workspace: Workspace
  onWorkspaceChange: (workspace: Workspace) => void
  initialMembers?: WorkspaceMember[]
}) {
  const [initialState] = useState(() => {
    const cached = workspaceDataCache.get(workspace.id)
    const cachedData = cached && cached.expiresAt > Date.now() ? cached.data : null
    return {
      data: cachedData ?? { ...emptyData, members: initialMembers ?? [] },
      hadCachedData: Boolean(cachedData),
    }
  })
  const [data, setData] = useState<WorkspaceSettingsData>(
    initialState.data,
  )
  const [loading, setLoading] = useState(
    !initialState.hadCachedData && !initialMembers,
  )
  const [refreshing, setRefreshing] = useState(!initialState.hadCachedData)
  const [busy, setBusy] = useState<string | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'member' | 'admin'>('member')
  const [domain, setDomain] = useState('')
  const [ssoDomain, setSsoDomain] = useState(workspace.sso_domain ?? '')
  const [ssoProviderId, setSsoProviderId] = useState(workspace.sso_provider_id ?? '')
  const [requireSso, setRequireSso] = useState(workspace.require_sso)
  const [externalPolicy, setExternalPolicy] =
    useState<ExternalSharingPolicy>(workspace.external_sharing_policy)
  const [publicLinkPolicy, setPublicLinkPolicy] =
    useState<PublicLinkPolicy>(workspace.public_link_policy)
  const [linkEditing, setLinkEditing] = useState(workspace.link_editing_allowed)

  const setCachedData = useCallback((
    update: WorkspaceSettingsData | ((current: WorkspaceSettingsData) => WorkspaceSettingsData),
  ) => {
    setData((current) => {
      const next = typeof update === 'function' ? update(current) : update
      workspaceDataCache.set(workspace.id, {
        data: next,
        expiresAt: Date.now() + WORKSPACE_DATA_TTL_MS,
      })
      return next
    })
  }, [workspace.id])

  async function reload() {
    setRefreshing(true)
    try {
      setCachedData(await loadWorkspaceData(workspace.id, true))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load workspace')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    loadWorkspaceData(workspace.id)
      .then((next) => {
        if (!cancelled) setCachedData(next)
      })
      .catch((error) => {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : 'Could not load workspace')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
          setRefreshing(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [setCachedData, workspace.id])

  const readiness = useMemo(() => {
    const checks = [
      { label: 'Workspace created', ready: true },
      { label: 'Administrator coverage', ready: data.members.some((m) => m.role === 'admin') },
      { label: 'Company domain verified', ready: data.domains.some((d) => d.verified_at) },
      {
        label: 'Sharing policy reviewed',
        ready:
          workspace.external_sharing_policy !== 'allowed' ||
          workspace.public_link_policy === 'blocked',
      },
      {
        label: 'SSO connected',
        ready: workspace.sso_status === 'active',
        optional: workspace.subscription_tier !== 'enterprise',
      },
    ]
    const required = checks.filter((check) => !check.optional)
    const completed = required.filter((check) => check.ready).length
    return { checks, completed, total: required.length }
  }, [data.domains, data.members, workspace])

  async function invite() {
    if (!inviteEmail.trim()) return
    setBusy('invite')
    try {
      const member = await addWorkspaceMember(
        workspace.id,
        inviteEmail.trim(),
        inviteRole,
      )
      setCachedData((current) => ({
        ...current,
        members: [
          ...current.members.filter((existing) => existing.id !== member.id),
          member,
        ],
      }))
      setInviteEmail('')
      toast.success(`Invitation prepared for ${member.email}`)
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add member')
    } finally {
      setBusy(null)
    }
  }

  async function removeMember(member: WorkspaceMember) {
    setBusy(member.id)
    try {
      await removeWorkspaceMember(workspace.id, member.id)
      setCachedData((current) => ({
        ...current,
        members: current.members.filter((row) => row.id !== member.id),
      }))
      toast.success(`${member.email} was removed`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove member')
    } finally {
      setBusy(null)
    }
  }

  async function changeRole(member: WorkspaceMember, role: 'member' | 'admin') {
    setBusy(member.id)
    try {
      const updated = await updateWorkspaceMemberRole(workspace.id, member.id, role)
      setCachedData((current) => ({
        ...current,
        members: current.members.map((row) => (row.id === updated.id ? updated : row)),
      }))
      toast.success(`Role updated for ${member.email}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change role')
    } finally {
      setBusy(null)
    }
  }

  async function addDomain() {
    if (!domain.trim()) return
    setBusy('domain')
    try {
      const added = await addWorkspaceDomain(workspace.id, domain)
      setCachedData((current) => ({
        ...current,
        domains: [...current.domains, added],
      }))
      setDomain('')
      toast.success('Domain added. Publish the DNS record to verify it.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add domain')
    } finally {
      setBusy(null)
    }
  }

  async function verifyDomain(item: WorkspaceDomain) {
    setBusy(item.id)
    try {
      const verified = await verifyWorkspaceDomain(workspace.id, item.id)
      setCachedData((current) => ({
        ...current,
        domains: current.domains.map((row) => (row.id === verified.id ? verified : row)),
      }))
      toast.success(`${verified.domain} is verified`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Domain is not verified yet')
    } finally {
      setBusy(null)
    }
  }

  async function savePolicies() {
    setBusy('policies')
    try {
      const updated = await updateWorkspacePolicies(workspace.id, {
        externalSharingPolicy: externalPolicy,
        publicLinkPolicy,
        linkEditingAllowed: linkEditing,
      })
      onWorkspaceChange(updated)
      toast.success('Sharing policy saved')
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save policy')
    } finally {
      setBusy(null)
    }
  }

  async function saveSso(status: 'configuring' | 'configured' | 'active') {
    setBusy('sso')
    try {
      const updated = await saveWorkspaceSsoConfiguration(workspace.id, {
        domain: ssoDomain,
        providerId: ssoProviderId,
        status,
        requireSso: status === 'active' ? requireSso : false,
      })
      onWorkspaceChange(updated)
      toast.success(
        status === 'active' ? 'SSO marked active' : 'SSO configuration saved',
      )
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save SSO')
    } finally {
      setBusy(null)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-72 items-center justify-center border-y border-border">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[17rem_1fr]">
      {refreshing ? (
        <div
          role="status"
          className="flex items-center gap-2 text-xs font-medium text-muted-foreground lg:col-span-2 lg:-mb-5"
        >
          <Loader2 className="size-3.5 animate-spin" />
          Syncing the latest workspace controls…
        </div>
      ) : null}
      <aside>
        <div className="sticky top-24">
          <p className="text-sm font-semibold">Enterprise readiness</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {readiness.completed} of {readiness.total} required controls ready
          </p>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-foreground transition-[width]"
              style={{ width: `${(readiness.completed / readiness.total) * 100}%` }}
            />
          </div>
          <ul className="mt-5 space-y-3">
            {readiness.checks.map((check) => (
              <li key={check.label} className="flex items-start gap-2.5 text-sm">
                <span
                  className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${
                    check.ready ? 'bg-accent-soft' : 'bg-muted'
                  }`}
                >
                  {check.ready ? (
                    <Check className="size-3" />
                  ) : (
                    <span className="size-1.5 rounded-full bg-muted-foreground/45" />
                  )}
                </span>
                <span className={check.ready ? '' : 'text-muted-foreground'}>
                  {check.label}
                  {check.optional ? (
                    <span className="ml-1 text-[10px] text-muted-foreground">optional</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {!workspace.onboarding_completed_at &&
          readiness.completed === readiness.total ? (
            <Button
              className="mt-6 w-full"
              onClick={async () => {
                await completeWorkspaceOnboarding(workspace.id)
                toast.success('Workspace marked ready for rollout')
              }}
            >
              <BadgeCheck className="size-4" />
              Mark ready
            </Button>
          ) : null}
        </div>
      </aside>

      <div className="min-w-0 divide-y divide-border border-y border-border">
        <WorkspaceSection
          icon={Users}
          title="People and roles"
          description="Invite employees and keep at least two administrators for recovery."
        >
          <div className="grid gap-2 sm:grid-cols-[1fr_8rem_auto]">
            <Input
              type="email"
              placeholder="employee@company.com"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && invite()}
            />
            <select
              value={inviteRole}
              onChange={(event) => setInviteRole(event.target.value as 'member' | 'admin')}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
            <Button onClick={invite} disabled={busy === 'invite'}>
              {busy === 'invite' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <UserPlus className="size-4" />
              )}
              Invite
            </Button>
          </div>
          <div className="mt-5 divide-y divide-border">
            {data.members.map((member) => (
              <div key={member.id} className="flex items-center gap-3 py-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                  {member.email[0]?.toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{member.email}</p>
                  <p className="text-xs capitalize text-muted-foreground">{member.status}</p>
                </div>
                {member.role === 'owner' ? (
                  <span className="text-xs font-medium text-muted-foreground">Owner</span>
                ) : (
                  <>
                    <select
                      value={member.role}
                      disabled={busy === member.id}
                      onChange={(event) =>
                        changeRole(member, event.target.value as 'member' | 'admin')
                      }
                      className="h-8 rounded-md border border-border bg-background px-2 text-xs capitalize"
                      aria-label={`Role for ${member.email}`}
                    >
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                    <button
                      onClick={() => removeMember(member)}
                      disabled={busy === member.id}
                      className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                      aria-label={`Remove ${member.email}`}
                    >
                      {busy === member.id ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Trash2 className="size-4" />
                      )}
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        </WorkspaceSection>

        <WorkspaceSection
          icon={Globe2}
          title="Company domains"
          description="Verification proves ownership. Auto-join stays off until an admin explicitly enables it."
        >
          <div className="flex gap-2">
            <Input
              placeholder="company.com"
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && addDomain()}
            />
            <Button variant="outline" onClick={addDomain} disabled={busy === 'domain'}>
              Add domain
            </Button>
          </div>
          <div className="mt-5 space-y-4">
            {data.domains.map((item) => (
              <div key={item.id} className="rounded-xl bg-muted/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{item.domain}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.verified_at ? 'Verified company domain' : 'Awaiting DNS verification'}
                    </p>
                  </div>
                  {item.verified_at ? (
                    <button
                      onClick={async () => {
                        const updated = await setWorkspaceDomainAutoJoin(
                          workspace.id,
                          item.id,
                          !item.auto_join,
                        )
                        setCachedData((current) => ({
                          ...current,
                          domains: current.domains.map((row) =>
                            row.id === updated.id ? updated : row,
                          ),
                        }))
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        item.auto_join ? 'bg-accent text-accent-foreground' : 'bg-card'
                      }`}
                    >
                      Auto-join {item.auto_join ? 'on' : 'off'}
                    </button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => verifyDomain(item)}
                      disabled={busy === item.id}
                    >
                      {busy === item.id ? <Loader2 className="size-4 animate-spin" /> : null}
                      Verify
                    </Button>
                  )}
                </div>
                {!item.verified_at && item.verify_token ? (
                  <div className="mt-4 grid gap-2 text-xs sm:grid-cols-[8rem_1fr_auto]">
                    <code className="rounded bg-card px-2 py-2">TXT</code>
                    <code className="min-w-0 overflow-x-auto rounded bg-card px-2 py-2">
                      _html-docs.{item.domain} → {item.verify_token}
                    </code>
                    <button
                      className="inline-flex items-center justify-center gap-1 rounded bg-card px-3 py-2 font-medium"
                      onClick={() => {
                        navigator.clipboard.writeText(item.verify_token!)
                        toast.success('Verification value copied')
                      }}
                    >
                      <Clipboard className="size-3.5" />
                      Copy
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </WorkspaceSection>

        <WorkspaceSection
          icon={ShieldCheck}
          title="Sharing policy"
          description="Choose the company-wide default before documents leave the workspace."
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <PolicyField label="People outside the workspace">
              <select
                value={externalPolicy}
                onChange={(event) =>
                  setExternalPolicy(event.target.value as ExternalSharingPolicy)
                }
                className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
              >
                <option value="blocked">Block external sharing</option>
                <option value="verified_domains">Verified domains only</option>
                <option value="admins_only">Require workspace admin approval</option>
                <option value="allowed">Allow external collaborators</option>
              </select>
            </PolicyField>
            <PolicyField label="Anyone-with-link and public access">
              <select
                value={publicLinkPolicy}
                onChange={(event) =>
                  setPublicLinkPolicy(event.target.value as PublicLinkPolicy)
                }
                className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
              >
                <option value="blocked">Block link sharing</option>
                <option value="admins_only">Workspace admins only</option>
                <option value="allowed">Allow link sharing</option>
              </select>
            </PolicyField>
          </div>
          <label className="mt-5 flex items-center justify-between gap-5 border-t border-border pt-5">
            <span>
              <span className="block text-sm font-medium">Allow link visitors to edit</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Keep this off for the safest enterprise default.
              </span>
            </span>
            <input
              type="checkbox"
              checked={linkEditing}
              onChange={(event) => setLinkEditing(event.target.checked)}
              className="size-4 accent-black"
            />
          </label>
          <Button className="mt-5" onClick={savePolicies} disabled={busy === 'policies'}>
            {busy === 'policies' ? <Loader2 className="size-4 animate-spin" /> : null}
            Save sharing policy
          </Button>
          {data.externalShares.length > 0 ? (
            <div className="mt-6 rounded-xl bg-muted/60 p-4">
              <p className="text-sm font-semibold">
                {data.externalShares.length} current external access grant
                {data.externalShares.length === 1 ? '' : 's'}
              </p>
              <div className="mt-3 space-y-2">
                {data.externalShares.slice(0, 6).map((share) => (
                  <Link
                    key={share.id}
                    href={`/documents/${share.document_id}`}
                    className="flex items-center gap-3 text-xs hover:underline"
                  >
                    <FileKey2 className="size-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{share.document_title}</span>
                    <span className="text-muted-foreground">
                      {share.email ?? `${share.kind} · ${share.role}`}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </WorkspaceSection>

        <WorkspaceSection
          icon={KeyRound}
          title="SAML single sign-on"
          description="Provision the SAML connection in Supabase, then record and test it here before enforcement."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <PolicyField label="Company email domain">
              <Input
                placeholder="company.com"
                value={ssoDomain}
                onChange={(event) => setSsoDomain(event.target.value)}
              />
            </PolicyField>
            <PolicyField label="Supabase SSO provider ID">
              <Input
                placeholder="Provider UUID after provisioning"
                value={ssoProviderId}
                onChange={(event) => setSsoProviderId(event.target.value)}
              />
            </PolicyField>
          </div>
          <label className="mt-5 flex max-w-xl items-start gap-3 rounded-xl border border-border bg-muted/25 p-4">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-foreground"
              checked={requireSso}
              onChange={(event) => setRequireSso(event.target.checked)}
              disabled={workspace.sso_status !== 'active'}
            />
            <span>
              <span className="block text-sm font-medium">
                Require SSO for workspace access
              </span>
              <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                Enable after the connection is active and tested with an employee account.
                The workspace owner keeps recovery access.
              </span>
            </span>
          </label>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => saveSso('configuring')} disabled={busy === 'sso'}>
              Save setup request
            </Button>
            <Button
              onClick={() => saveSso(ssoProviderId ? 'active' : 'configured')}
              disabled={busy === 'sso' || !ssoDomain || !ssoProviderId}
            >
              {busy === 'sso' ? <Loader2 className="size-4 animate-spin" /> : null}
              {workspace.sso_status === 'active' ? 'Save SSO policy' : 'Confirm tested connection'}
            </Button>
            <Link
              href={`/auth/login?redirect=${encodeURIComponent(`/workspaces/${workspace.slug}`)}`}
              className="inline-flex items-center gap-1.5 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Open SSO sign-in test
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Status: <span className="font-medium capitalize">{workspace.sso_status.replace('_', ' ')}</span>.
            Keep one non-SSO recovery owner until the company rollout is complete.
          </p>
        </WorkspaceSection>

        <WorkspaceSection
          icon={Clipboard}
          title="Recent administration activity"
          description="Security-relevant workspace events are retained for administrator review."
        >
          {data.audit.length === 0 ? (
            <p className="text-sm text-muted-foreground">No administration events yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {data.audit.slice(0, 12).map((event) => (
                <div key={event.id} className="flex items-start gap-4 py-3 text-sm">
                  <span className="mt-1 size-1.5 shrink-0 rounded-full bg-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{event.event_type.replaceAll('.', ' ')}</p>
                    {event.target_label ? (
                      <p className="truncate text-xs text-muted-foreground">{event.target_label}</p>
                    ) : null}
                  </div>
                  <time className="shrink-0 text-xs text-muted-foreground">
                    {new Date(event.created_at).toLocaleDateString()}
                  </time>
                </div>
              ))}
            </div>
          )}
        </WorkspaceSection>
      </div>
    </div>
  )
}

function WorkspaceSection({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof Users
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section className="py-8">
      <div className="flex gap-4">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft">
          <Icon className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-sans text-base font-semibold">{title}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            {description}
          </p>
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </section>
  )
}

function PolicyField({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="text-sm font-medium">
      {label}
      <div className="mt-1.5">{children}</div>
    </label>
  )
}
