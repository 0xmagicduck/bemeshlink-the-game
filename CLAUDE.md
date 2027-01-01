@AGENTS.md

# Claude Code

- One lot = one agent from `.claude/agents/`, one worktree, one branch, one PR. If an agent type is not registered yet, start a `general-purpose` agent and give it the path of the file.
- `reviewer` is read-only: give it a branch or a diff, never your conclusions.
- Agents may work all at once; the machine may not (10 cores, little free RAM): whole int and e2e suites take turns, three at a time.
- The repository is public: everything pushed, pull requests and issues included, is read by anybody.
- To resume the project, read `docs/PROGRESS.md` first.
