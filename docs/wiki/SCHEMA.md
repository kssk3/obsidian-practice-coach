# Wiki schema

Use [the index](index.md) to find the current domain policy. The wiki is development documentation. The coach reads its authored fixture corpus under `fixtures/`.

## Where information belongs

- `raw/<module>/` holds the code-derived baseline and later change or verification records. Preserve each record and append a new file for a correction or a new candidate. Record the source revision or the file hashes for a local candidate, the exact identifiers, the evidence, and its limits.
- `knowledge/<domain>.md` presents current behavior in one Markdown page for people and agents. Include `title`, `doc_type: knowledge_summary`, `tags`, `sources`, `last_updated` and a visible summary. Link directly to the supporting raw records.
- [Sources](sources.md) gives references a stable ID, revision, and location. Keep private vault content out of the project.
- [The decision log](log.md) records an ID, work ID, status, Before, After, evidence, and limit. Use `proposed` for a change awaiting implementation or evidence, `verified` for a supported outcome at a specific revision, and `superseded` with a replacement decision ID when applicable.

## Review a change

1. Before implementation, read affected knowledge pages, then follow their raw links. Record the affected policies, identifiers, callers, and expected behavior in the work unit or decision.
2. After implementation, add a raw change record from the actual candidate, affected contracts, test output, and review. Check for changes in policy, inputs, outputs, and exceptions.
3. Review that interpretation against the candidate under the [project workflow](../project/WORKFLOW.md). Promote verified behavior to the affected knowledge pages and update the index and decision log. Keep unverified changes in the decision log.
4. Run `npm run wiki:lint`. Also compare cited behavior and identifiers with the code and verify that the index and knowledge agree. Link lint checks file targets and log structure. Review checks the meaning and freshness of the policy.

The first slice uses local candidate hashes and manual review. The [LINE Plus reference](https://techblog.lycorp.co.jp/ko/llm-wiki-code-driven-knowledge-ssot) automates raw updates from source PR merges, with a reviewed spec PR before ingest into knowledge.
