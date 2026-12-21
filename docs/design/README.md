# Matlao design documentation

Produced 12 December 2026 from a browser run of the v10 prototype, a signed-in read of staging and the source at `main` `febf1ff`.

1. [v10 prototype audit](01-V10-PROTOTYPE-AUDIT.md): what v10 contains and how it behaves.
2. [v10 vs staging parity](02-V10-STAGING-PARITY.md): 64 items compared, statuses, evidence, overall answer.
3. [Design system](03-DESIGN-SYSTEM.md): the standard for all Matlao interface work, with tokens.
4. [System architecture](04-SYSTEM-ARCHITECTURE.md): how the product is built, inconsistencies, target.
5. [Implementation log](05-IMPLEMENTATION-LOG.md): what was changed, validation, prioritised plan.
6. [v10 parity re-check, 12 December 23:00](06-V10-PARITY-RECHECK-2026-12-12.md): 145 capabilities traced in code, staging routes and type checked; replaces the counts in Document 2.
7. [Admin doctrine](07-ADMIN-DOCTRINE.md) (M-101, 13 December): mindset, principles, groups and checklist for every staff page.

Above all of these sits the [Product Experience and Quality Standard](../quality/README.md) (M-136, 21 December), with its [quality gate](../quality/QUALITY-GATE.md) and the living [experience audit](../quality/EXPERIENCE-AUDIT.md).

Evidence: [prototype screenshots](evidence/prototype) (routes at 1440 and 390, interaction states), [staging screenshots](evidence/staging) (950px, signed in, nothing changed), [after the fixes](evidence/after) (local build).

Tokens: [`apps/web/src/app/tokens.css`](../../apps/web/src/app/tokens.css). Living status stays in [the tracker](../handoff/IMPLEMENTATION_STATUS.md).
