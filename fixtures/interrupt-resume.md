# Synthetic practice corpus

## Interrupt and resume

When an interrupted node resumes on the same thread, it starts again from the beginning of that node. An already completed setup node is not run again. Keep a one-time persisted side effect out of the pre-interrupt section, and make the write idempotent so a retry cannot duplicate it.
