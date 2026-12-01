# Good AI Advisor engineering knowledge

This is the project's curated engineering playbook. It records approved
patterns and their scope; it is not a copy of another project's whole
architecture or dependency list.

## Read by task

| Task | Read next |
| --- | --- |
| Frontend structure or component boundaries | [Frontend architecture](frontend-architecture.md), [frontend patterns](frontend-patterns.md), then current UI code |
| Frontend state, auth, forms, or API calls | [Frontend patterns](frontend-patterns.md), [decisions](decisions.md), then current UI code |
| Add or change a dependency | [Technologies](technologies.md), relevant [decisions](decisions.md), then package and lock files |
| Backend/API/schema work | `AGENTS.md`, `README.md`, database ERD and current backend code/tests |
| Review or debugging | Relevant architecture/pattern, [lessons](lessons.md), affected tests and the applicable Superpowers workflow |
| Change an approved pattern | Update the decision with its replacement and verification status |

## Status and authority

- **Observed:** present in code or package files; not necessarily approved.
- **Approved:** explicitly chosen for this project and scope.
- **Proposed:** an inference awaiting user approval.
- **Deferred:** not part of the current checkpoint.
- **Superseded:** historical only; follow the named replacement.
- **Verification:** record separately. An approved pattern is not proof that
  the current implementation passes tests.

Current user instructions and repository instructions take precedence. Inspect
the current branch and code before applying examples. The reference project
[`travel-insurance-ai-advisor`](https://github.com/ubungmeister/travel-insurance-ai-advisor/tree/main/docs/knowledge)
is a source of patterns, not a mandate to copy its backend routes, UI
libraries, or full architecture.

Never put passwords, service-role keys, access/refresh tokens, or private chat
content in this playbook.
