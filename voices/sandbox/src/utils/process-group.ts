import type { ChildProcess } from "node:child_process";

/** Largest number of bytes kept per stream before the child is stopped. */
export const MAX_CAPTURE_BYTES = 4 * 1024 * 1024;

/** Whether children get their own process group, so the whole tree can be killed. */
export const OWN_GROUP = process.platform !== "win32";

/**
 * Kill a child and everything it started. A shell that backgrounds a job
 * leaves it holding the output pipes, so killing only the shell would leave
 * the run waiting for the job to exit.
 *
 * @param child - A child spawned with `detached: OWN_GROUP`.
 */
export function killTree(child: ChildProcess): void {
  try {
    if (OWN_GROUP && child.pid !== undefined) {
      process.kill(-child.pid, "SIGKILL");
      return;
    }
  } catch {
    // The group is already gone, or could not be signalled: fall back to the child.
  }
  child.kill("SIGKILL");
}

/**
 * A byte collector that stops keeping data past `MAX_CAPTURE_BYTES`.
 *
 * @param onFull - Called once, when the cap is first passed.
 */
export function boundedCollector(onFull: () => void): {
  push: (chunk: Buffer) => void;
  chunks: Buffer[];
  full: () => boolean;
} {
  const chunks: Buffer[] = [];
  let size = 0;
  let full = false;
  return {
    chunks,
    full: () => full,
    push: (chunk) => {
      if (full) return;
      const room = MAX_CAPTURE_BYTES - size;
      if (chunk.length > room) {
        chunks.push(chunk.subarray(0, room));
        full = true;
        onFull();
        return;
      }
      chunks.push(chunk);
      size += chunk.length;
    },
  };
}
