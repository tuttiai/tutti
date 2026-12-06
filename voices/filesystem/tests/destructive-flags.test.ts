import { describe, it, expect } from "vitest";
import { deleteFileTool } from "../src/tools/delete-file.js";
import { moveFileTool } from "../src/tools/move-file.js";
import { writeFileTool } from "../src/tools/write-file.js";

// Marking these changes when a HITL-enabled runtime pauses for approval, so it is an owner
// decision rather than part of the redaction fix. The tests record the gap until then.
describe("filesystem destructive flags", () => {
  it.fails("marks delete_file destructive, as peers mark their deletes", () => {
    expect(deleteFileTool.destructive).toBe(true);
  });

  it.fails("marks move_file destructive, as it can overwrite a file", () => {
    expect(moveFileTool.destructive).toBe(true);
  });

  it.fails("marks write_file destructive, as it can overwrite a file", () => {
    expect(writeFileTool.destructive).toBe(true);
  });
});
