# Project agent instructions (datencafe)

## docs/todo.md discipline (ALWAYS, no exceptions)

`docs/todo.md` is the single working list of unfinished, project-level
items (handoff leftovers, pending verifications, follow-up changes).

1. **On every session start**: read `docs/todo.md`. If the list has
   open items, ask the user whether (and which) items should be handled
   in this session — before starting unrelated work. The user may defer;
   then just proceed with their task.
2. **When finishing a change** (before reporting it ready, and always
   before archiving per the OpenSpec discipline): check which items the
   change completed or invalidated. Update `docs/todo.md` in the same
   session — strike finished items (with a one-line evidence pointer),
   rewrite items whose state changed, add genuinely new leftovers the
   change created. Never report "done" with a stale todo list.
3. **When creating architecture or follow-up handoff docs**: register
   actionable leftovers in `docs/todo.md` instead of leaving them only
   in prose of handoff documents.

Keep `docs/todo.md` in English; thorough enough to resume an item cold
(context, exact commands, acceptance criteria).
