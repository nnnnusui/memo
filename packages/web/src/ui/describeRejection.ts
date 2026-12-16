/** A short reason for a rejected command, such as `needs editor` or `lastOwner`. */
export const describeRejection = (error: unknown): string => {
  const { kind, reason, error: cause } = (error ?? {}) as {
    kind?: string;
    reason?: { kind?: string; role?: string };
    error?: { kind?: string };
  };
  if (kind === "rejected" && cause?.kind) return cause.kind;
  if (kind !== "forbidden") return kind ?? "rejected";
  return reason?.kind === "needsRole" ? `needs ${reason.role}` : `forbidden: ${reason?.kind ?? "?"}`;
};
