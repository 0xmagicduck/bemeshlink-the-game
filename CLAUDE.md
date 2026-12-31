@AGENTS.md

# Claude Code

- One lot = one agent from `.claude/agents/`, one worktree, one branch, one PR. If an agent type is not registered yet, start a `general-purpose` agent and give it the path of the file.
- `reviewer` is read-only: give it a branch or a diff, never your conclusions.
- At most 4 agents in parallel (10 cores, little free RAM).
- To resume the project, read `docs/PROGRESS.md` first.
