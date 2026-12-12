import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import worker from "../handler.mjs";

const migrations = new URL("../drizzle/", import.meta.url);
const bottomMigration = "0011_personal_bottom_slot";

async function applyMigration(db, tag) {
  const sql = await readFile(new URL(tag + ".sql", migrations), "utf8");
  db.exec("BEGIN");
  try {
    for (const statement of sql.split(/^--> statement-breakpoint$/m)) {
      if (statement.trim()) db.exec(statement);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function d1Adapter(db) {
  return {
    prepare(query) {
      return { bind(...values) {
        const statement = db.prepare(query);
        return {
          first: async () => statement.get(...values),
          all: async () => ({results: statement.all(...values)}),
          run: async () => statement.run(...values)
        };
      }};
    },
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  };
}

test("wardrobe migration preserves existing users, assets and reservation state across upgrade and backup restore", async t => {
  let sqlite;
  try {sqlite = await import("node:sqlite")}
  catch {return t.skip("The migration rehearsal requires Node with node:sqlite")}
  const dir = await mkdtemp(join(tmpdir(), "vell-wardrobe-upgrade-"));
  const db = new sqlite.DatabaseSync(join(dir, "upgrade.sqlite"));
  t.after(async () => {
    db.close();
    await rm(dir, {recursive: true, force: true});
  });
  const {entries} = JSON.parse(await readFile(new URL("meta/_journal.json", migrations), "utf8"));
  const migrationIndex = entries.findIndex(entry => entry.tag === bottomMigration);
  assert.ok(migrationIndex > 0);
  for (const {tag} of entries.slice(0, migrationIndex)) await applyMigration(db, tag);

  const identity = "qa-owner";
  const owner = createHash("sha256").update(identity).digest("hex");
  const top = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const bottom = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const look = {source:"wardrobe", characterId:"male", look:0};
  const library = [{look:0, characterId:"male"}];
  db.prepare("INSERT INTO wardrobe_items VALUES(?,?,?,?,?,?)").run(owner, top, "Existing tee", "shirt", 1, "{}");
  db.prepare("INSERT INTO wardrobe_outfits VALUES(?,?,?)").run(owner, top, "night");
  db.prepare("INSERT INTO wardrobe_studio VALUES(?,?,?)").run(owner, JSON.stringify(look), JSON.stringify(library));
  db.prepare("INSERT INTO garment_trial_calls(user_id,input_digest,stage,started_ms,operation) VALUES (?,?,?,?,?)")
    .run(identity, "archive", "try-on", 10, "compiler");
  db.prepare("INSERT INTO first_garment_trial VALUES (?,?,?)").run(identity, 10, 150);

  const priorState = database => ({
    outfits: database.prepare("SELECT owner,top,trousers FROM wardrobe_outfits").all(),
    items: database.prepare("SELECT * FROM wardrobe_items").all(),
    studio: database.prepare("SELECT * FROM wardrobe_studio").all(),
    trialCalls: database.prepare("SELECT * FROM garment_trial_calls").all(),
    trialBudget: database.prepare("SELECT * FROM first_garment_trial").all()
  });
  const before = priorState(db);
  const backupPath = join(dir, "before-0011.sqlite");
  await sqlite.backup(db, backupPath);
  await applyMigration(db, bottomMigration);

  assert.deepEqual(priorState(db), before);
  const columns = db.prepare("PRAGMA table_info(wardrobe_outfits)").all();
  assert.deepEqual(columns.map(column => column.name), ["owner","top","trousers","bottom"]);
  assert.equal(columns.at(-1).notnull, 0);
  const env = {
    DB: d1Adapter(db),
    BUCKET: {
      async get(key) {
        assert.equal(key, `wardrobe/${owner}/${top}/layer`);
        return {body:"existing R2 layer fixture", httpMetadata:{contentType:"image/png"}};
      }
    }
  };
  const origin = "https://migration.fixture";
  const send = (query = "", init, actor = identity) => worker.fetch(new Request(origin+"/api/wardrobe"+query, {
    ...init, headers:{Origin:origin, "oai-authenticated-user-id":actor}
  }), env);
  const get = async () => (await send()).json();
  let state = await get();
  assert.deepEqual(state.outfit, {topId:top, bottomId:null, trousers:"night"});
  assert.deepEqual(state.selection, look);
  assert.deepEqual(state.library, library);
  assert.equal(await (await send("?id="+top+"&part=layer")).text(), "existing R2 layer fixture");
  assert.equal((await send("?id="+top+"&part=layer", undefined, "another-account")).status, 404);

  db.prepare("INSERT INTO wardrobe_items VALUES(?,?,?,?,?,?)").run(owner,bottom,"New trousers","trousers",2,"{}");
  const selection = {...look, build:"Athletic", height:185};
  assert.equal((await send("", {method:"PATCH", body:JSON.stringify({bottomId:bottom, selection})})).status, 200);
  // The v43 Worker can still update its original columns after the additive upgrade.
  db.prepare("INSERT INTO wardrobe_outfits(owner,trousers) VALUES (?,?) ON CONFLICT(owner) DO UPDATE SET trousers=excluded.trousers")
    .run(owner, "street");
  state = await get();
  assert.deepEqual(state.outfit, {topId:top, bottomId:bottom, trousers:"street"});
  assert.deepEqual(state.selection, selection);

  const backup = new sqlite.DatabaseSync(backupPath, {readOnly:true});
  const restoredPath = join(dir, "restored.sqlite");
  try {await sqlite.backup(backup, restoredPath)}
  finally {backup.close()}
  const restored = new sqlite.DatabaseSync(restoredPath);
  try {
    assert.equal(restored.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    assert.deepEqual(priorState(restored), before);
    assert.throws(() => restored.prepare("SELECT bottom FROM wardrobe_outfits"), /no such column/);
    await applyMigration(restored, bottomMigration);
    assert.deepEqual(priorState(restored), before);
    assert.equal(restored.prepare("SELECT bottom FROM wardrobe_outfits").get().bottom, null);
  } finally {restored.close()}
});
