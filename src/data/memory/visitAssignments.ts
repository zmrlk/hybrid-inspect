type LockTask = () => void | Promise<void>;

export interface AssignmentLocks {
  request(name: string, task: LockTask): Promise<void>;
  request(name: string, options: { mode: 'shared' }, task: LockTask): Promise<void>;
  query(): Promise<LockManagerSnapshot>;
}

// The journal lives as long as the in-memory demo. A shared Web Lock marks each open
// repository, including tabs that have not assigned anything yet. After the last tab
// closes (or crashes), the first new repository discards the old sequence numbers.
export function visitAssignments(demoId: string, locks: AssignmentLocks) {
  const key = 'redactbay:visit-assignments:' + demoId;
  const members = 'redactbay:visit-members:' + demoId;
  let leave!: () => void;
  const lifetime = new Promise<void>(resolve => { leave = resolve; });
  let member: Promise<void> | undefined;
  const joined = locks.request(key, async () => {
    const { held } = await locks.query();
    if (!held?.some(lock => lock.name === members)) localStorage.removeItem(key);
    await new Promise<void>((resolve, reject) => {
      member = locks.request(members, { mode: 'shared' }, () => {
        resolve();
        return lifetime;
      }).catch(reject);
    });
  });
  // Storage access can be denied. Surface that failure to the caller on assignment.
  void joined.catch(() => {});

  return {
    close() {
      // Queue departure before another repository can open a fresh demo with the same id.
      void locks.request(key, async () => { leave(); await member; });
    },
    async commit(orderId: string, sequence: number, write: (reserve: () => void) => void) {
      await joined;
      await locks.request(key, async () => {
        const entries: [string, number][] = JSON.parse(localStorage.getItem(key) ?? '[]');
        const latest = new Map(entries);
        if ((latest.get(orderId) ?? 0) >= sequence) throw new Error('The work order has changed.');
        write(() => {
          latest.set(orderId, sequence);
          localStorage.setItem(key, JSON.stringify([...latest]));
        });
      });
    },
  };
}
