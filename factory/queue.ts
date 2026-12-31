export type Change = { branch: string; sha: string };
export type Rejection = Change & { reason: "tests failed" | "conflicts with trunk" };

type Group = {
  changes: Change[];
  /** This group plus everything in the group before it already failed as one commit. */
  badIfPreviousLands: boolean;
};

export type Queue = { groups: Group[]; landed: Change[]; rejected: Rejection[] };

export function open(changes: Change[], maxBatch: number): Queue {
  const groups: Group[] = [];
  for (let at = 0; at < changes.length; at += maxBatch) {
    groups.push({ changes: changes.slice(at, at + maxBatch), badIfPreviousLands: false });
  }
  return { groups, landed: [], rejected: [] };
}

export function current(queue: Queue): Change[] {
  return queue.groups[0]?.changes ?? [];
}

function independent(groups: Group[]): Group[] {
  return groups.map((group, index) => (index === 0 ? { ...group, badIfPreviousLands: false } : group));
}

/** The current group passed on every platform and is on trunk. */
export function pass(queue: Queue): Queue {
  const [group, next, ...rest] = queue.groups;
  if (!group) throw new Error("nothing is being tested");
  const landed = { ...queue, landed: [...queue.landed, ...group.changes] };
  if (!next) return { ...landed, groups: [] };
  const after = { ...landed, groups: [next, ...rest] };
  return next.badIfPreviousLands ? fail(after) : after;
}

/** The current group failed. One change is rejected, more are split in half. */
export function fail(queue: Queue): Queue {
  const [group, ...rest] = queue.groups;
  if (!group) throw new Error("nothing is being tested");
  const others = independent(rest);
  const [first] = group.changes;
  if (group.changes.length === 1) {
    return { ...queue, groups: others, rejected: [...queue.rejected, { ...first!, reason: "tests failed" }] };
  }
  const middle = Math.floor(group.changes.length / 2);
  return {
    ...queue,
    groups: [
      { changes: group.changes.slice(0, middle), badIfPreviousLands: false },
      { changes: group.changes.slice(middle), badIfPreviousLands: true },
      ...others,
    ],
  };
}

/**
 * The change at this index of the current group does not merge. The first change conflicts with
 * trunk itself, so it is rejected. A later one conflicts only with its neighbours, which may still
 * be rejected, so it waits for its own turn.
 */
export function conflict(queue: Queue, index: number): Queue {
  const [group, ...rest] = queue.groups;
  const change = group?.changes[index];
  if (!group || !change) throw new Error("no such change");
  const others = independent(rest);
  const alone = (changes: Change[]): Group[] => (changes.length > 0 ? [{ changes, badIfPreviousLands: false }] : []);
  if (index === 0) {
    const rejected: Rejection[] = [...queue.rejected, { ...change, reason: "conflicts with trunk" }];
    return { ...queue, rejected, groups: [...alone(group.changes.slice(1)), ...others] };
  }
  return { ...queue, groups: [...alone(group.changes.slice(0, index)), ...alone(group.changes.slice(index)), ...others] };
}
