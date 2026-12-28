import { createAssignment, type AssignmentState as AnyAssignmentState } from "@/shared/core/authz/Assignment";

import type { ReferentKind } from "@/core/domain/model/Vocabulary";

import type { Role } from "./Role";

export type { AssignmentError } from "@/shared/core/authz/Assignment";

export type AssignmentAttributes = {
  /**
   * In the text of a document or a text chunk; for a referent or a workspace, in the details of it or of the memos in
   * it.
   */
  writes: Role;
  referentKind?: ReferentKind;
  /**
   * Kept by the parts of a comment that was promoted: the domain's rule then finds no comment and refuses (see
   * `Checks`).
   */
  inComment?: boolean;
};

export type AssignmentState = AnyAssignmentState<AssignmentAttributes>;

export const Assignment = createAssignment<AssignmentAttributes>();
