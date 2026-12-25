import Link from 'next/link'
import { ArrowUpRight, BookOpen, Briefcase, Code2, FileText, GitPullRequest, Search } from 'lucide-react'
import { CopyTextButton } from '@/components/copy-text-button'

const templates = [
  {
    title: 'PRD / spec', icon: FileText,
    prompt: 'Turn my notes into a product spec. Separate user needs, scope, and non-goals. Give each requirement a testable acceptance criterion and flag decisions for the product lead.',
  },
  {
    title: 'Research report', icon: Search,
    prompt: 'Summarize the supplied sources around my research question. Cite each finding, show where sources disagree, and list gaps for a subject expert to check.',
  },
  {
    title: 'PR walkthrough', icon: GitPullRequest,
    prompt: 'Walk a reviewer through this branch’s diff. Map each behavior change to a file and a test, distinguish untested paths, and highlight the riskiest change for review.',
  },
  {
    title: 'Client proposal', icon: Briefcase,
    prompt: 'Use my brief to draft a client proposal with deliverables, milestones, and exclusions. Mark missing dates and costs as open questions. Ask for approval on each milestone.',
  },
  {
    title: 'Codebase explainer', icon: Code2,
    prompt: 'Trace one request from entry point to storage in this repo. Draw the flow, cite the files and functions, and ask the maintainer to check error handling at each boundary.',
  },
  {
    title: 'Course', icon: BookOpen,
    prompt: 'Turn my material into a three-lesson course outline. Include a worked example and a practice task for each lesson. Ask a learner to mark the first confusing step.',
  },
]

const instruction = 'Use webdocs to create a private HTML draft with editable sections. Ask me before sharing. When I ask for revisions, read the comments and update the same document.'

export function ReviewTemplates() {
  return (
    <section id="templates" aria-labelledby="template-heading" className="mx-auto max-w-[1240px] px-5 py-12 sm:px-8">
      <h2 id="template-heading" className="text-2xl font-semibold tracking-tight">Six prompts for your next review</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
        Paste a prompt into your agent with your source material. Every prompt includes this instruction.
      </p>
      <p className="mt-3 max-w-3xl border-l-4 border-citron-signal pl-4 text-sm leading-6">{instruction}</p>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {templates.map(({ icon: Icon, title, prompt }) => (
          <article key={title} className="flex flex-col rounded-xl border bg-card p-5">
            <h3 className="flex items-center gap-3 text-lg font-semibold">
              <Icon aria-hidden className="size-5" /> {title}
            </h3>
            <p className="mb-6 mt-3 flex-1 text-sm leading-6 text-muted-foreground">{prompt}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CopyTextButton text={prompt + '\n\n' + instruction} label="Copy prompt" name={title} />
              <Link href="/create#install" className="inline-flex items-center gap-1 text-sm hover:underline">
                Install <ArrowUpRight className="size-4" aria-hidden />
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
