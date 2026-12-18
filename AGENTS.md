# Nexus3D agent instructions

## GitHub sync

The owner wants the GitHub repository (`origin`, branch `main`) updated after every finished change in this workspace.

- After a change is complete and its checks pass, commit the changed files and push to GitHub. Do not leave finished work only on this machine.
- Commit only complete, verified work. Do not commit `node_modules/`, build output (`dist/`, `dist-demo/`, `dist-guide-app/`), logs, tarballs, or secrets.
- Before committing, run the checks for the change: `npm run typecheck` and `npm test`, or `npm run verify` for engine, renderer, package, packaging, or build changes (about 4.5 minutes; run it in the background and wait for it).
- A local `post-commit` hook pushes `main` to `origin` after each commit. If its output says the push failed, run `git push origin main`; if that fails too, report the failure to the user and keep the commit local.
- Do not amend or force-push commits that are already pushed.
- Bump the version and create a tag only for a release, when pinned consumers need the update, or when the user asks. Push a new tag with `git push origin v<version>`.
- If `origin` is missing, do not invent a URL. Tell the user to run the one-time setup: `npm run github:setup -- "<Name>" "<E-Mail>" "<GitHub-URL or owner/repo>"` with an empty GitHub repository. Details are in `docs/RELEASE.md#github-distribution`.
- Keep the commit message to one short sentence that says why. Follow the agent's commit footer rules.
