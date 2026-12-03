/**
 * Guards the ZeroDB API paths used by lib/zerodb.ts.
 *
 * Four paths in this file returned 404 against the live API, so semantic
 * search, document upsert and file upload were each silently broken in a
 * template people clone as a starting point.
 *
 * Verified against https://api.ainative.studio/openapi.json (authoritative,
 * 3262 paths) and by unauthenticated probe with a same-namespace control:
 *
 *   CONTROLS (paths that cannot exist, to prove 404 means "absent")
 *     GET /api/v1/public/memory/v2/zzz-nope-xyz        -> 404
 *     GET /api/v1/public/embeddings/zzz-nope-xyz       -> 404
 *     GET /api/v1/projects/{id}/zzz-nope-xyz           -> 404
 *
 *   DEAD (all absent from the schema)
 *     GET  /api/v1/public/memory/v2/search             -> 404
 *     GET  /api/v1/public/memory/v2/embed-batch        -> 404
 *     GET  /api/v1/public/storage/upload               -> 404
 *     POST /api/v1/instant-db                          -> 404
 *
 *   LIVE (all present in the schema)
 *     GET  /api/v1/public/memory/v2/recall             -> 405
 *     GET  /api/v1/public/embeddings/embed-and-store   -> 405
 *     GET  /api/v1/projects/{id}/files/upload          -> 401
 *     POST /api/v1/public/instant-db                   -> 451
 *
 * This asserts the path strings in the SOURCE rather than exercising a mock
 * server: a mock answers whatever path the code sends, which is precisely how
 * these shipped broken. Checking the source is the one assertion a mock cannot
 * satisfy.
 *
 * Run: node --test tests/
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Source with comments stripped, so this file's own narrative is not matched. */
function code(relPath) {
  return readFileSync(join(root, relPath), "utf8")
    .split("\n")
    .filter((l) => {
      const t = l.trimStart();
      return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
    })
    .join("\n");
}

const DEAD_PATHS = [
  "/api/v1/public/memory/v2/search",
  "/api/v1/public/memory/v2/embed-batch",
  "/api/v1/public/storage/upload",
];

const REQUIRED_PATHS = [
  "/api/v1/public/memory/v2/recall",
  "/api/v1/public/embeddings/embed-and-store",
  "/files/upload",
];

describe("lib/zerodb.ts API paths", () => {
  const src = code("lib/zerodb.ts");

  for (const dead of DEAD_PATHS) {
    it(`does not call the 404 path ${dead}`, () => {
      assert.ok(
        !src.includes(dead),
        `lib/zerodb.ts still calls ${dead}, which is absent from the API schema`,
      );
    });
  }

  for (const live of REQUIRED_PATHS) {
    it(`calls the live path ${live}`, () => {
      assert.ok(
        src.includes(live),
        `lib/zerodb.ts no longer references ${live} — this test must not pass ` +
          `merely because the call was deleted`,
      );
    });
  }

  it("scopes file upload to a project id", () => {
    // The real route is /api/v1/projects/{project_id}/files/upload; a bare
    // /files/upload would 404.
    assert.match(
      src,
      /\/api\/v1\/projects\/\$\{PROJECT_ID\}\/files\/upload/,
      "file upload is not project-scoped",
    );
  });

  it("sends embed-and-store the fields its schema requires", () => {
    // Schema: required ['texts', 'project_id']; optional metadata_list.
    // The old `documents` array shape would be rejected.
    assert.ok(src.includes("texts:"), "embed-and-store call omits `texts`");
    assert.ok(
      src.includes("project_id:"),
      "embed-and-store call omits `project_id`",
    );
    assert.ok(
      !src.includes("{ documents: docs }"),
      "still sends the `documents` payload, which embed-and-store does not accept",
    );
  });
});

describe("documented bootstrap endpoint", () => {
  it("README and lib use /api/v1/public/instant-db, not the 404 /api/v1/instant-db", () => {
    for (const f of ["README.md", "lib/zerodb.ts"]) {
      const text = readFileSync(join(root, f), "utf8");
      assert.ok(
        !/[^/]api\/v1\/instant-db/.test(text),
        `${f} documents /api/v1/instant-db, which returns 404 (correct: /api/v1/public/instant-db)`,
      );
    }
  });
});
