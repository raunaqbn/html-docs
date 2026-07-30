import { Users } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAllUsers } from '@/app/admin/_lib/admin-queries'

const PLAN_BADGES: Record<string, string> = {
  free: 'bg-muted text-muted-foreground',
  starter: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  pro: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  business: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
}

export default async function UsersPage() {
  const admin = createAdminClient()
  const users = await getAllUsers(admin)

  return (
    <div className="space-y-10">
      <div>
        <p className="eyebrow mb-3">All users</p>
        <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1] mb-2">
          Users ({users.length.toLocaleString()})
        </h1>
        <p className="text-muted-foreground">
          Every registered user with their activity stats. Sorted by last
          active (most recent first). No document names are shown.
        </p>
      </div>

      <div
        className="rounded-xl border bg-card overflow-hidden"
        style={{ borderColor: 'var(--border)' }}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border)' }}
        >
          <h2 className="font-serif text-lg font-semibold">
            All users
          </h2>
          <Users className="size-4 text-muted-foreground" />
        </div>
        {users.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">No users yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr
                  className="border-b text-left text-xs text-muted-foreground uppercase tracking-wide"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Signed up</th>
                  <th className="px-4 py-3 font-medium">Last active</th>
                  <th className="px-4 py-3 font-medium text-right">Docs</th>
                  <th className="px-4 py-3 font-medium text-right">Views</th>
                  <th className="px-4 py-3 font-medium text-right">Comments</th>
                  <th className="px-4 py-3 font-medium text-right">AI credits</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user, idx) => (
                  <tr
                    key={user.id}
                    className={idx !== users.length - 1 ? 'border-b' : ''}
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="size-7 shrink-0 rounded-full bg-accent/10 flex items-center justify-center text-xs font-medium text-accent">
                          {user.displayName[0]?.toUpperCase() ?? '?'}
                        </div>
                        <span className="font-medium text-foreground truncate max-w-[140px]">
                          {user.displayName}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground truncate max-w-[200px]">
                      {user.email ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          'px-2 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wide ' +
                          (PLAN_BADGES[user.plan] ?? PLAN_BADGES.free)
                        }
                      >
                        {user.plan === 'business' ? 'pro' : user.plan}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      {formatDistanceToNow(new Date(user.createdAt), { addSuffix: true })}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      {user.lastActive
                        ? formatDistanceToNow(new Date(user.lastActive), { addSuffix: true })
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {user.docsCreated}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {user.docsViewed}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {user.commentsCount}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {user.aiCreditsUsed.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
