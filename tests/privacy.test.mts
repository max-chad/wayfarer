import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { type TestContext } from "node:test";
import { z } from "zod";

process.env.DATABASE_PATH = ":memory:";
process.env.AI_PROVIDER = "local";
process.env.DEMO_MODE = "invalid";
process.env.PAYMENTS_MODE = "invalid";

const { openDatabase } = await import("../lib/db");
const { parseJson } = await import("../lib/api");
const { aiStatus, noteClaudeError } = await import("../lib/ai/claude");
const { GET: health } = await import("../app/api/health/route");
const { DEMO_EMAIL, seedDatabase, SEED_VERSION } = await import("../lib/seed");
const { getUserForLogin, getUserById } = await import("../lib/data/users");
const { ApiKeyLimitError, authenticateApiRequest, createApiKey } = await import("../lib/data/apikeys");
const { DEMO_MODE, PAYMENTS_MODE } = await import("../lib/data/billing");
const { changePassword } = await import("../lib/data/account");
const { hashPassword, randomToken, verifyPassword } = await import("../lib/password");
const { getUpload, saveUpload } = await import("../lib/data/misc");
const { getReviewSummary } = await import("../lib/ai/features");
const { createReview, getReview, userReviews, setReviewStatus, saveReviewTranslation, moderationQueue, deleteReview } = await import("../lib/data/reviews");
const { respondToReview } = await import("../lib/data/business");
const { addTripItem, createTrip, duplicateTrip, getTrip, getTripByShareToken, updateTrip } = await import("../lib/data/trips");

function fixture(t: TestContext) {
  const conn = openDatabase(":memory:");
  globalThis.__wayfarerDb = conn;
  t.after(() => {
    conn.close();
    globalThis.__wayfarerDb = undefined;
  });
  conn.exec(`
    INSERT INTO users (username, display_name) VALUES ('author', 'Author'), ('operator', 'Operator');
    INSERT INTO destinations (slug, name, country, country_code, continent, lat, lng)
      VALUES ('town', 'Town', 'Country', 'XY', 'Continent', 0, 0);
    INSERT INTO places (destination_id, slug, name, type, lat, lng) VALUES (1, 'cafe', 'Cafe', 'restaurant', 0, 0);
    INSERT INTO businesses (place_id, user_id, contact_name, status) VALUES (1, 2, 'Operator', 'verified');
  `);
  return conn;
}

test("the JSON parser accepts parameters only on the JSON media type", async () => {
  const body = z.object({ id: z.number() });
  const parse = (type: string) => parseJson(new Request("https://example.invalid", {
    method: "POST", headers: { "content-type": type }, body: JSON.stringify({ id: 1 }),
  }), body);
  assert.deepEqual(await parse("Application/JSON; charset=utf-8"), { data: { id: 1 } });
  for (const type of ["application/json-seq", "text/plain; example=application/json"]) {
    const result = await parse(type);
    assert.ok("error" in result);
    assert.equal(result.error.status, 415);
  }
});

test("AI diagnostics and failed health checks omit private error text", async (t) => {
  const conn = fixture(t);
  const warnings = t.mock.method(console, "warn", () => {});
  const marker = "private fixture detail";
  noteClaudeError("planner", new Error(marker), Date.now());
  assert.doesNotMatch(aiStatus().lastError!, /private fixture/);
  // Match the SDK class loaded by tsx for the CommonJS application module.
  const { RateLimitError } = createRequire(import.meta.url)("@anthropic-ai/sdk") as typeof import("@anthropic-ai/sdk");
  noteClaudeError("planner", new RateLimitError(429, {}, marker, new Headers()), Date.now());
  assert.match(aiStatus().lastError!, /Rate limited/);
  assert.doesNotMatch(aiStatus().lastError!, /private fixture/);
  assert.doesNotMatch(JSON.stringify(warnings.mock.calls.map((call) => call.arguments)), /private fixture/);
  t.mock.method(conn, "prepare", () => { throw new Error(marker); });
  const response = await health();
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /private fixture/);
});

test("the public key-limit message stays separate from storage errors", (t) => {
  const conn = fixture(t);
  for (let i = 0; i < 5; i++) createApiKey(1, "Fixture");
  assert.throws(() => createApiKey(1, "Extra"), ApiKeyLimitError);
  t.mock.method(conn, "prepare", () => { throw new Error("storage"); });
  assert.throws(() => createApiKey(1, "Extra"), (error) => !(error instanceof ApiKeyLimitError));
});

test("startup refuses to reseed populated or incompatible databases", (t) => {
  const conn = fixture(t);
  const users = () => conn.prepare("SELECT username FROM users ORDER BY id").all();
  const before = users();
  assert.throws(() => seedDatabase(conn), /migration/);
  conn.prepare("INSERT INTO meta VALUES ('seeded_version', 'previous')").run();
  assert.throws(() => seedDatabase(conn), /migration/);
  conn.prepare("UPDATE meta SET value = ? WHERE key = 'seeded_version'").run(SEED_VERSION);
  seedDatabase(conn);
  assert.deepEqual(users(), before);
});

test("unknown modes disable simulations and previously issued demo credentials", (t) => {
  const conn = fixture(t);
  assert.equal(DEMO_MODE, false);
  assert.equal(PAYMENTS_MODE, "live");
  conn.prepare("UPDATE users SET email = ? WHERE id = 1").run(DEMO_EMAIL);
  assert.equal(getUserForLogin("author") == null, true);
  assert.equal(getUserForLogin(DEMO_EMAIL) == null, true);
  assert.equal(getUserById(1), null);
  assert.equal(getUserById(2)?.username, "operator");
  const { key } = createApiKey(1, "Fixture");
  assert.equal(authenticateApiRequest(new Request("https://example.invalid/", { headers: { "x-api-key": key } })).ok, false);
});

test("changing a password revokes only the matching sessions and protects the shared identity", (t) => {
  const conn = fixture(t);
  const current = randomToken(), next = randomToken();
  conn.prepare("UPDATE users SET password_hash = ?").run(hashPassword(current));
  conn.prepare("UPDATE users SET email = ? WHERE id = 2").run(DEMO_EMAIL);
  for (const id of [1, 1, 2]) conn.prepare("INSERT INTO sessions VALUES (?, ?, datetime('now', '+1 day'), datetime('now'))").run(randomToken(), id);
  assert.throws(() => changePassword(2, current, next), /shared demo/);
  assert.throws(() => changePassword(1, next, current), /incorrect/);
  assert.equal(conn.prepare("SELECT COUNT(*) FROM sessions").pluck().get(), 3);
  changePassword(1, current, next);
  assert.deepEqual(conn.prepare("SELECT user_id FROM sessions").pluck().all(), [2]);
  assert.ok(verifyPassword(next, getUserForLogin("author")?.password_hash));
});

test("draft photos and held reviews become public only at publication", (t) => {
  const conn = fixture(t);
  const photo = saveUpload(1, "image/jpeg", Buffer.from("synthetic image"));
  const owner = { id: 1, role: "user" } as const;
  const other = { id: 2, role: "user" } as const;
  const moderator = { id: 3, role: "admin" } as const;
  assert.ok(getUpload(photo, owner));
  assert.equal(getUpload(photo, other), undefined);
  assert.equal(getUpload(photo, moderator), undefined);
  assert.equal(getUpload(photo, null), undefined);
  const input = {
    placeId: 1, userId: 1, rating: 4, title: "Lunch", body: "A quiet table.",
    tripType: "couples" as const, visitDate: "2026-03", subRatings: {}, photos: [`/api/uploads/${photo}`],
  };
  assert.throws(() => createReview({ ...input, userId: 2 }), /yourself/);
  const { id } = createReview(input);
  setReviewStatus(id, "flagged");
  assert.equal(getReview(id), null);
  assert.equal(userReviews(1).length, 0);
  assert.equal(userReviews(1, 30, 2).length, 0);
  assert.equal(userReviews(1, 30, 1)[0].status, "flagged");
  assert.equal(moderationQueue()[0].id, id);
  assert.equal(getUpload(photo, null), undefined);
  assert.ok(getUpload(photo, moderator));
  assert.throws(() => respondToReview(1, id, "Thank you"), /not found/);
  saveReviewTranslation(id, { title: "Title", body: "Body" });
  assert.equal(conn.prepare("SELECT translation FROM reviews WHERE id = ?").pluck().get(id), null);
  setReviewStatus(id, "published");
  assert.equal(userReviews(1)[0].id, id);
  assert.ok(getUpload(photo, null));
  assert.equal(respondToReview(1, id, "Thank you"), true);
  assert.equal(getReview(id)?.ownerResponse, "Thank you");
  setReviewStatus(id, "removed");
  assert.equal(getReview(id), null);
  assert.equal(userReviews(1, 30, 1).length, 0);
  assert.equal(getUpload(photo, null), undefined);
  deleteReview(id, 1);
  assert.equal(getUpload(photo, other), undefined);
});

test("replacing a withdrawn review cannot reuse its cached summary", async (t) => {
  const conn = fixture(t);
  const place = { id: 1, type: "restaurant" as const, name: "Cafe", category: "Cafe", rating: 4, reviewCount: 1, destinationName: "Town" };
  conn.prepare("INSERT INTO reviews(user_id, place_id, title, body, visit_date, rating) VALUES (1, 1, 'Lunch', 'A quiet table.', '2026-03', 4)").run();
  assert.ok(await getReviewSummary(place));
  conn.prepare("UPDATE ai_cache SET value = ?").run(JSON.stringify({ headline: "First summary" }));
  assert.equal((await getReviewSummary(place))?.headline, "First summary");
  setReviewStatus(1, "removed");
  assert.equal(await getReviewSummary(place), null);
  conn.prepare("INSERT INTO reviews(user_id, place_id, title, body, visit_date, rating) VALUES (2, 1, 'Dinner', 'Baked bread.', '2026-03', 4)").run();
  const replacement = await getReviewSummary(place);
  assert.ok(replacement && replacement.headline !== "First summary");
});

test("private trips stay private and shared copies omit booking references", (t) => {
  fixture(t);
  const id = createTrip(1, { title: "Private weekend", destinationId: null });
  const note = "Booked ✓ · WF-DEMO42 · 2 people — garden table";
  addTripItem(id, { day: 1, note });
  const token = getTrip(id, 1)!.shareToken!;
  assert.equal(getTrip(id, undefined), null);
  assert.equal(getTrip(id, 2), null);
  assert.equal(getTripByShareToken(token), null);
  assert.equal(duplicateTrip(id, 2), null);
  updateTrip(id, { isPublic: true });
  const copy = duplicateTrip(id, 2)!;
  for (const trip of [getTrip(id, undefined), getTripByShareToken(token), getTrip(id, 2), getTrip(copy, 2)]) {
    assert.match(trip!.items[0].note, /garden table/);
    assert.doesNotMatch(trip!.items[0].note, /WF-DEMO42/);
  }
  assert.equal(getTrip(id, 1)!.items[0].note, note);
  updateTrip(id, { isPublic: false });
  assert.equal(getTripByShareToken(token), null);
});
