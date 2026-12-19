const segmentPattern = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

/**
 * Throws unless the segment is lower snake_case, which keeps `-` free to join the segments.
 */
export const checkIdSegment = (segment: string) => {
  if (!segmentPattern.test(segment)) throw new Error(`Invalid id "${segment}": use lower snake_case`);
};

/**
 * A scope of ids: its own full id, and the ids claimed in it while mounted. Each id is one or more segments, joined
 * with `-` after the scope's.
 */
export const createIdScope = (prefix: string | undefined, warn: (id: string, scope: string) => void) => {
  const claimed = new Map<string, number>();
  const relative = (segments: readonly string[]) => {
    segments.forEach(checkIdSegment);
    return segments.join("-");
  };
  const resolve = (...segments: string[]) => {
    const id = relative(segments);
    return prefix === undefined ? id : `${prefix}-${id}`;
  };
  return {
    resolve,
    /** Claims the id, warning when it is claimed already; returns its full id and the release. */
    claim: (...segments: string[]) => {
      const id = relative(segments);
      const count = (claimed.get(id) ?? 0) + 1;
      claimed.set(id, count);
      if (count > 1) warn(id, prefix ?? "");
      let released = false;
      return {
        id: resolve(...segments),
        release: () => {
          if (released) return;
          released = true;
          const current = claimed.get(id) ?? 0;
          if (current <= 1) claimed.delete(id);
          else claimed.set(id, current - 1);
        },
      };
    },
  };
};

export type IdScope = ReturnType<typeof createIdScope>;
