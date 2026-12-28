import { RoleLadder } from "@/shared/core/authz/RoleLadder";

export type Role = "viewer" | "commenter" | "annotator" | "editor" | "owner";

export const Role = RoleLadder.of<Role>(["viewer", "commenter", "annotator", "editor", "owner"]);
