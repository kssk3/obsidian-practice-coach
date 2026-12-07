import { createHash, randomUUID } from "node:crypto";
import {
  closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, openSync,
  readFileSync, realpathSync, unlinkSync, writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import type { ExportWorker } from "../../contracts/src/index.js";

function digest(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

function collision(): Error {
  return Object.assign(new Error("Export collision: existing file differs from the approved card"), {
    code: "EXPORT_CONFLICT",
  });
}

function verifyExisting(destination: string, approved: Buffer): void {
  const existing = lstatSync(destination);
  if (!existing.isFile()) throw collision();
  let file: number;
  try {
    file = openSync(destination, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (hasCode(error, "ELOOP")) throw collision();
    throw error;
  }
  try {
    const info = fstatSync(file);
    if (!info.isFile() || info.ino !== existing.ino || info.dev !== existing.dev ||
        info.size !== approved.length || digest(readFileSync(file)) !== digest(approved)) {
      throw collision();
    }
  } finally {
    closeSync(file);
  }
}

export function createExporter(directory: string): ExportWorker {
  const configured = resolve(directory);
  if (!lstatSync(configured).isDirectory()) throw new Error("Export directory must be a real directory");
  const root = realpathSync(configured);
  const identity = lstatSync(root);

  function verifyRoot(): void {
    const current = lstatSync(root);
    if (!current.isDirectory() || current.ino !== identity.ino || current.dev !== identity.dev ||
        realpathSync(configured) !== root) {
      throw new Error("Export directory has changed");
    }
  }

  return ({ draftId, markdown }) => {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(draftId)) throw new Error("Invalid draft ID");
    const filename = `practice-${digest(draftId)}.md`;
    const destination = join(root, filename);
    const approved = Buffer.from(markdown);
    const temporary = join(root, `.practice-${randomUUID()}.tmp`);

    verifyRoot();
    const file = openSync(temporary, "wx", 0o600);
    const staged = fstatSync(file);
    try {
      try {
        writeFileSync(file, approved);
        fsyncSync(file);
      } finally {
        closeSync(file);
      }
      verifyRoot();
      try {
        linkSync(temporary, destination);
      } catch (error) {
        if (!hasCode(error, "EEXIST")) throw error;
        verifyExisting(destination, approved);
      }
      return { filename };
    } finally {
      const current = lstatSync(temporary, { throwIfNoEntry: false });
      if (current?.ino === staged.ino && current.dev === staged.dev) unlinkSync(temporary);
    }
  };
}
