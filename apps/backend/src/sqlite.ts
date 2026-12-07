import { DatabaseSync } from "node:sqlite";
import { emptyState, type CoachState, type Store } from "../../../packages/hub/src/index.js";

export function openStore(path: string): { store: Store; close: () => void } {
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS coach_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        state TEXT NOT NULL CHECK (json_valid(state))
      )
    `);
    db.prepare("INSERT OR IGNORE INTO coach_state VALUES (1, ?)").run(JSON.stringify(emptyState()));
  } catch (error) {
    db.close();
    throw error;
  }

  const selectState = db.prepare("SELECT state FROM coach_state WHERE id = 1");
  const setState = db.prepare("UPDATE coach_state SET state = ? WHERE id = 1");
  function readState(): CoachState {
    const row = selectState.get();
    if (typeof row?.state !== "string") throw new Error("Missing local coach state");
    return JSON.parse(row.state) as CoachState;
  }

  return {
    store: {
      read: (work) => work(readState()),
      update: (work) => {
        db.exec("BEGIN IMMEDIATE");
        try {
          const state = readState();
          const result = work(state);
          setState.run(JSON.stringify(state));
          db.exec("COMMIT");
          return result;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      },
    },
    close: () => db.close(),
  };
}
