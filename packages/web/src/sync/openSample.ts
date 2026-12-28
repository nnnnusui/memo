import type { Role } from "@/core/authz/Role";
import { Actor } from "@/shared/core/es/Actor";

import { seedNote, seedRelations, type Seeded } from "./seed";
import type { WorkerServer } from "./WorkerServer";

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
 * The one kept under `key` in `localStorage`, or a new one when there is none or the server does not know it. Resolves
 * once it is all stored, so that what the page sends next does not wait behind it.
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
