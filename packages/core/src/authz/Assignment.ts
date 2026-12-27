import { createAssignment, type AssignmentState as AnyAssignmentState } from "@/shared/core/authz/Assignment";

import type { ReferentKind } from "@/core/domain/model/Vocabulary";

import type { Role } from "./Role";

export type { AssignmentError } from "@/shared/core/authz/Assignment";

/** What the rules read of an ID itself, so that none reads what the ID is in. */
export type AssignmentAttributes = {
  /**
   * The role that writing in the ID needs: in the text of a document or a text chunk, and for a referent or a
   * workspace, in the details of it or of the memos in it.
   */
  writes: Role;
  /** The kind of a referent. */
  referentKind?: ReferentKind;
  /**
   * Whether the ID is a comment, or was created as a part of one, such as its details. A part keeps it when the comment
   * is promoted, as the rule it lets pass is the domain's, which then finds no comment and refuses (see `Checks`).
   */
  inComment?: boolean;
};

/** What decides one ID of this project: the access it names, and the attributes the rules read. */
export type AssignmentState = AnyAssignmentState<AssignmentAttributes>;

/** The assignment aggregate of this project. */
export const Assignment = createAssignment<AssignmentAttributes>();
