import type { Role } from "@/core/authz/Role";
import { Actor } from "@/shared/core/es/Actor";

import { seedNote, seedRelations, type Seeded } from "./seed";
import type { WorkerServer } from "./WorkerServer";

/** The IDs of the sample note, as a page keeps them. */
export type Sample = Omit<Seeded, "stored">;

const load = (key: string): Sample | undefined => {
  try {
    const text = localStorage.getItem(key);
    return text === null ? undefined : JSON.parse(text) as Sample;
  } catch {
    return undefined;
  }
};

/**
 * The sample note and relations of the user `owner` that this browser made before, kept under `key` in `localStorage`,
 * or new ones when there are none or the server does not know them. Resolves once they are all stored, so that what the
 * page sends next does not wait behind them.
 */
export const openSample = async (
  server: WorkerServer, key: string, owner: string, members: Readonly<Record<string, Role>> = {},
): Promise<Sample> => {
  const kept = load(key);
  if (kept && await server.canRead({ kind: "workspace", id: kept.workspace }, Actor.user(owner))) return kept;
  const { stored, ...sample } = seedNote(server, owner, members);
  await stored;
  await seedRelations(server, owner, sample.workspace);
  localStorage.setItem(key, JSON.stringify(sample));
  return sample;
};
