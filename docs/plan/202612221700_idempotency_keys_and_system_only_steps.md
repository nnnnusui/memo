# Idempotency keys and system-only process steps

## Intent

Give each identifier one job, and rest the guarantee against interference on who sent a command, never on how hard an
ID is to guess. A command's ID identifies the command instance and is a UUID like every other ID; deduplication is
asked for by a key of its own; a command that only a process may send is refused to anyone else by the policy.

## Decisions

- **A command's ID is a UUID, whoever sends it.** `Command.create` gives each command a UUID v7, and a process no
  longer chooses its commands' IDs. The bus refuses a command ID that is not a UUID from any actor, and the validators
  check it too, as `SentCommand` now turns every ID of a command into a UUID, its metadata included.
- **Deduplication is by `metadata.idempotencyKey`, optional, and per issuer.** The bus copies the key into the
  metadata of the events it appends, and answers a command whose key the target's stream already holds, from the same
  actor, with those events. Only the same actor matches, the system included, so a key another actor used first
  neither blocks nor answers the command. A command without a key is not deduplicated; the client sends each command
  once, and a rejected command it sends again is a new command.
- **A process names each command by a key,** `ProcessCommand.idempotencyKey`, derived from the process and its step
  as the ID was, such as `<move>/place`, so a command sent again after a failure, or by a process rebuilt from the
  events, takes effect once. A rejection is fed back with the key and the process's correlation ID, so a process no
  longer parses an ID to find itself.
- **The steps of a process are the system's only.** `textChunk.placeRange`, `textChunk.completeMoveOut` and
  `referent.deleteAsPartOf` join `referent.deriveName` as `systemOnly` in the policy: no client can send a step of a
  process, so none can take its place, whatever its key or ID.
- **Replicas keep confirming by `causationId`,** which is the command's ID: identifying which command an event came
  from is what the ID is for.

## Steps

1. `@/shared`: `idempotencyKey` in the metadata of commands and events; the bus deduplicates by it and the actor, and
   refuses a non-UUID command ID from every actor; `ProcessCommand` and the rejected `ProcessInput` carry the key and
   the correlation ID; the runner sends each command with a new UUID and the key.
2. `@/core`: the processes and the name derivation name their commands by key and correlate rejections by the
   correlation ID; the policy refuses the steps of processes to every actor but the system; `SentCommand` checks
   every ID of a command.
3. Tests, `docs/ARCHITECTURE.md` and the glossary.
