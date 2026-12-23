# Security review: workflows and supply chain

This repository builds and publishes `@gcoredev/fastedge-sdk-js` to npm, and its release
pipeline deploys a test app to the FastEdge platform. A defect in `.github/**` can leak a
key or publish a package nobody reviewed.

Check every change to `.github/**`, a `Dockerfile` or a lock file against the classes
below. `workflow-lint.yaml` checks the classes marked *(linted)* on every change to
`.github/**`; the rest need a reader.

- **C1 PR code on trusted runners or near secrets** *(linted)*. This repository is
  public: no job runs on a self-hosted runner. `pull_request_target` or `workflow_run`
  that checks out PR code while secrets are available is a finding.
- **C2 Secrets handed to movable code** *(linted)*. Every action outside this repository
  is pinned to a full commit SHA (Dependabot keeps the pins current), above all one that
  receives a secret or a write token.
- **C3 Floating tools where secrets or publishing are** *(partly linted)*. A job that holds
  a secret or publishes installs only exact versions: no `curl | sh`, no `dlx` or
  `@latest`, no unpinned image or toolchain (the compiler image is pinned by digest in the
  root `Dockerfile`; semantic-release runs from the lock file). Lock files are committed
  and installs are frozen (`pnpm --frozen-lockfile`).
- **C4 Untrusted text in scripts** *(linted)*. PR titles, bodies, branch names, comment
  text, workflow inputs and step outputs are never interpolated into a `run:` script with
  `${{ }}`; pass them through `env:`.
- **C5 Poisoned caches** *(partly linted)*. A job that publishes does not restore a cache
  that a pull-request job can write.
- **C6 Secrets in the repository.** No credential in committed files or history. Each
  secret lives in the GitHub environment of the one job that uses it, the environment
  allows only the branches that job runs on, and a secret no workflow reads is deleted.
  npm publishing uses trusted publishing (OIDC), not a stored token.
- **C7 Over-broad tokens** *(partly linted)*. `permissions:` are the least each workflow
  or job needs, with read-only as the default; checkouts that do not push set
  `persist-credentials: false`. No workflow uses Vault: secrets come from GitHub environments.
- **C8 Runner and repository settings** *(not lintable)*. Self-hosted runner groups must
  not accept public repositories, and release jobs must not run on reused runners with
  leftover tools or images. Checked in the organisation settings, not in this tree.

Releases run only from the release branches listed in `deploy.yaml`; the live test uses
the `prod` environment on `main` and `preprod` on the other release branches, each holding
only its own key.
