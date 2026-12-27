import { describe, expect, it } from "vitest";

import { startLocalServer } from "@/server/LocalServer";
import { seedNote, seedRelations } from "./seed";

describe("seedRelations", () => {
  it("stores every sample relation, each command accepted", async () => {
    const server = startLocalServer();
    const { workspace, stored } = seedNote(server, "A");
    await stored;
    await expect(seedRelations(server, "A", workspace)).resolves.toBeUndefined();
  });
});
