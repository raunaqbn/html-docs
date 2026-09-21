# Vercel deployment triggers

Vercel requires the triggering commit's author to have project access for this private repository. The `Trigger Vercel for collaborator commits` GitHub Actions workflow checks the latest `main` commit after each push. If its author email is `asavari@stripe.com`, it appends an empty commit authorized by Raunaq, using his Vercel-linked Git identity. Asavari's original commits and authorship remain intact.

The workflow uses the repository's built-in `GITHUB_TOKEN` with `contents: write`; no personal access token is stored. Updates are fast-forward only, and concurrent changes are rechecked. A newer commit by another author makes the automatic trigger unnecessary. The appended commit is authored by Raunaq, so it does not match the collaborator condition. GitHub also prevents pushes made with `GITHUB_TOKEN` from recursively starting Actions workflows.

To manually retrigger a deployment, run this workflow from GitHub Actions with `retrigger` enabled. The default manual run only repairs a tip authored by Asavari. This handles production pushes and merges into `main`; it does not enable PR preview deployments for her branches.

If Asavari changes her Git author email, update the email condition. If Raunaq changes his Vercel-linked Git identity, update `identity`. Branch protections must allow the workflow's fast-forward push. Deployment still requires valid Vercel environment variables, including `OPENROUTER_API_KEY` for the OpenRouter gateway.
