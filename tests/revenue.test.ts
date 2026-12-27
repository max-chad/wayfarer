import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import HowWeMakeMoney from "../app/how-we-make-money/page";
import { StackedBars } from "../components/business/Charts";
import { businessDirectoryStats } from "../lib/data/business";
import { availability, cancelBooking, createBooking, recordClickout } from "../lib/data/commerce";
import { aiCostEstimate, mrr, partnerSplit, plusCohorts, recentBookings, reportingPeriod, revenueByDay, revenueSummary, revenueWindow, subscriptionMovement, topEarners } from "../lib/data/revenue";
import { openDatabase } from "../lib/db";
import { addDays, todayIso } from "../lib/pricing";
import { demoFiles } from "../scripts/demo-report";

process.env.DATABASE_PATH = ":memory:";

function fixture(t: TestContext) {
  const conn = openDatabase(":memory:");
  globalThis.__wayfarerDb = conn;
  t.after(() => {
    conn.close();
    globalThis.__wayfarerDb = undefined;
  });
  conn.exec(`
    INSERT INTO users (username, display_name) VALUES ('traveler', 'Traveler');
    INSERT INTO destinations (slug, name, country, country_code, continent, lat, lng)
      VALUES ('paris', 'Paris', 'France', 'FR', 'Europe', 48.8, 2.3);
    INSERT INTO places (destination_id, slug, name, type, lat, lng, price_usd) VALUES
      (1,'stay','Stay','hotel',0,0,100), (1,'park','Park','attraction',0,0,0),
      (1,'show','Show','attraction',0,0,20), (1,'walk','Walk','experience',0,0,50),
      (1,'cafe','Cafe','restaurant',0,0,0);
  `);
  return conn;
}

test("public walkthrough reproduces the isolated seed and renders without reading the app database", () => {
  const examples = demoFiles();
  for (const [name, expected] of Object.entries(examples)) {
    assert.equal(readFileSync(`data/generated/${name}`, "utf8").replaceAll("\r\n", "\n"), expected);
    assert.doesNotMatch(expected, /WF-DEMO|@wayfarer|\/admin/);
  }
  const sample = JSON.parse(examples["demo-report.json"]);
  const graphic = examples["demo-report.svg"];
  assert.match(graphic, /<title id="title">Wayfarer simulated marketplace, Jun 1, 2026/);
  assert.match(graphic, /<desc id="description">Hotel referrals/);
  assert.doesNotMatch(graphic, /<script|href=|NaN|Infinity/);
  assert.equal(sample.activity.referralCents, sample.cents.affiliate);
  assert.equal(sample.activity.commissionCents, sample.cents.commission);
  const html = renderToStaticMarkup(HowWeMakeMoney());
  assert.equal(globalThis.__wayfarerDb, undefined);
  assert.match(html, /Simulated example/);
  assert.match(html, /Fees per 100 views/);
  assert.doesNotMatch(html, /WF-DEMO|@wayfarer|\/admin/);
});

test("the weekend guide covers every destination and reconciles each two-person budget", () => {
  const [routes, costs] = readFileSync("data/generated/weekends.md", "utf8").split("## Costs for two");
  const rows = (s: string) => s.split(/\r?\n/).filter((line) => line.startsWith("| ") && !line.startsWith("| Destination "))
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
  const itineraries = rows(routes);
  const budgets = rows(costs);
  assert.equal(new Set(itineraries.map(([name]) => name)).size, 32);
  assert.equal(itineraries.length, budgets.length);
  const dollars = (amount: string) => Number(amount.replace(/[$,]/g, ""));
  for (const [i, [name, total, first, second]] of itineraries.entries()) {
    assert.ok(first && second);
    const [city, ...amounts] = budgets[i];
    assert.equal(city, name);
    assert.equal(amounts.pop(), total);
    assert.equal(amounts.reduce((sum, item) => sum + dollars(item), 0), dollars(total));
    if (i) assert.ok(dollars(total) >= dollars(itineraries[i - 1][1]));
  }
});

test("eligible journeys, gaps and all revenue sources use identical UTC boundaries across leap day", (t) => {
  fixture(t).exec(`
    INSERT INTO place_daily (day,place_id,views,clickouts,clickout_cents,bookings,commission_cents) VALUES
      ('2024-02-27',1,10,1,100,0,0), ('2024-02-28',1,40,2,135,0,0), ('2024-02-28',2,11,0,0,0,0),
      ('2024-03-01',3,3,0,0,1,80), ('2024-03-01',4,25,0,0,2,800), ('2024-03-01',5,7,0,0,1,450),
      ('2024-03-02',4,1,0,0,1,999);
    INSERT INTO businesses (place_id,user_id,contact_name,status) VALUES (1,1,'Owner','verified');
    INSERT INTO campaigns (business_id,place_id,name,daily_budget_cents,cpc_cents,starts_at) VALUES (1,1,'Campaign',500,100,'2024-01-01');
    INSERT INTO campaign_daily (campaign_id,day,spend_cents) VALUES (1,'2024-02-28',100), (1,'2024-03-02',500);
    INSERT INTO invoices (stream,description,amount_cents,created_at) VALUES
      ('subscriptions','Monthly',599,'2024-02-28 00:00:00'), ('api','Monthly',29900,'2024-02-29 17:00:00'),
      ('business','Monthly',7900,'2024-03-01 23:59:59'), ('subscriptions','Annual',4799,'2024-03-02 00:00:00');
  `);
  const period = { start: "2024-02-28", end: "2024-03-02" };
  const days = revenueByDay(period);
  assert.deepEqual(days.map((d) => [d.day, d.total, d.views]), [
    ["2024-02-28", 834, 51], ["2024-02-29", 29900, null], ["2024-03-01", 9230, 35],
  ]);
  const { total, byStream, activity } = revenueSummary(days);
  assert.equal(total, 39964);
  assert.equal(byStream.reduce((n, s) => n + s.cents, 0), total);
  assert.deepEqual(activity, {
    views: 86, hotelViews: 40, clickouts: 2, referralCents: 135, bookableViews: 35, bookings: 4, commissionCents: 1330,
    listingDays: 2, hotelDays: 1, bookableDays: 1,
  });
  assert.deepEqual(topEarners(period, 2).map((p) => p.slug), ["walk", "cafe"]);
  const html = renderToStaticMarkup(StackedBars({ days, streams: byStream.map((s) => s.k) }));
  assert.match(html, /Daily amounts in USD/);
  assert.match(html, /<caption/);
  assert.match(html, /No data/);
  assert.match(html, /\$299\.00/);
});

test("a zero day counts as covered, but missing days and a zero comparison base suppress estimates", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2024-03-30T00:00:00Z") });
  const conn = fixture(t);
  assert.deepEqual(reportingPeriod(30), { start: "2024-03-01", end: "2024-03-31" });
  const insert = conn.prepare("INSERT INTO place_daily (day,place_id,views,clickout_cents) VALUES (?,1,0,?)");
  for (let i = 0; i < 29; i++) insert.run(addDays("2024-03-01", i), 100);
  assert.equal(revenueWindow(30).annualised, null);
  insert.run("2024-03-30", 0);
  assert.equal(revenueWindow(30).annualised, Math.round(2900 / 30 * 365));
  assert.equal(revenueWindow(30).growth, null);
  for (let i = 1; i <= 30; i++) insert.run(addDays("2024-03-01", -i), 0);
  assert.equal(revenueWindow(30).growth, null);
  conn.exec("UPDATE place_daily SET clickout_cents = 1450 WHERE day = '2024-02-29'");
  assert.equal(revenueWindow(30).growth, 100);
  assert.equal(revenueWindow(90).growth, null);
  const first = revenueByDay({ start: "2024-03-30", end: "2024-03-31" });
  const html = renderToStaticMarkup(StackedBars({ days: first, streams: ["affiliate", "commission"] }));
  assert.match(html, /\$0\.00/);
  assert.match(html, /No data/);
});

test("opening retention excludes new starts and uses effective expiry, including exact period boundaries", (t) => {
  fixture(t).exec(`
    INSERT INTO subscriptions (user_id,product,price_cents,started_at,current_period_end,status,cancel_at_period_end,canceled_at) VALUES
      (1,'plus',599,'2024-01-01','2024-02-29 23:59:59','canceled',1,'2024-02-04'),
      (1,'plus',599,'2024-02-01','2024-03-01 00:00:00','canceled',1,'2024-02-04'),
      (1,'plus',599,'2024-02-10','2024-04-01 00:00:00','canceled',1,'2024-03-19'),
      (1,'plus',599,'2024-02-12','2024-04-12','active',1,'2024-03-15'),
      (1,'plus',599,'2024-03-01 00:00:00','2024-04-20','active',0,NULL),
      (1,'plus',599,'2024-04-01 00:00:00','2024-05-01','active',0,NULL),
      (1,'api_growth',29900,'2024-01-01','2024-04-01','active',0,NULL);
  `);
  assert.deepEqual(subscriptionMovement({ start: "2024-03-01", end: "2024-04-01" }),
    { opening: 3, retained: 2, pending: 2, started: 1, ended: 1 });
});

test("start-month cohorts keep a fixed denominator and wait for every member to reach each age", (t) => {
  fixture(t).exec(`
    INSERT INTO subscriptions (user_id,product,price_cents,interval,started_at,current_period_end,status) VALUES
      (1,'plus',599,'month','2024-01-01','2024-01-31','canceled'),
      (1,'plus',4799,'year','2024-01-02','2025-01-02','active'),
      (1,'plus',599,'month','2024-02-01','2024-05-01','active'),
      (1,'plus',599,'month','2024-02-10','2024-03-11','canceled'),
      (1,'plus',599,'month','2024-03-03','2024-05-03','active'),
      (1,'api_growth',29900,'month','2024-03-04','2024-05-04','active');
  `);
  assert.deepEqual(plusCohorts(new Date("2024-04-01T00:00:00Z")), [
    { month: "2024-03", starts: 1, day30: null, day60: null, day90: null },
    { month: "2024-02", starts: 2, day30: 1, day60: null, day90: null },
    { month: "2024-01", starts: 2, day30: 1, day60: 1, day90: 1 },
  ]);
  assert.equal(mrr().totalCents, 29900 + 599 * 2 + Math.round(4799 / 12));
});

test("the click log keeps repeats and Book Direct while the daily counter filters repeats", (t) => {
  fixture(t);
  const stay = { pl: 1, ci: todayIso(), pr: 10000, n: 1, g: 2 };
  const paid = recordClickout({ ...stay, pk: "lodgely" }, "fixture", null);
  recordClickout({ ...stay, pk: "lodgely" }, "fixture", null);
  recordClickout({ ...stay, pk: "direct" }, "fixture", null);
  const period = reportingPeriod(2);
  const { activity } = revenueSummary(revenueByDay(period));
  assert.equal(activity.clickouts, 2);
  assert.ok(paid.revenueCents > 0);
  assert.equal(activity.referralCents, paid.revenueCents);
  assert.deepEqual(partnerSplit(period).rows.map((r) => [r.partner, r.clicks, r.paid]), [["lodgely", 2, 1], ["direct", 1, 0]]);
});

test("real reservation creation, cancellation and repeated cancellation leave consistent commissions", (t) => {
  fixture(t);
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2024-06-01T12:00:00Z") });
  const date = "2024-06-11";
  const slot = availability(5, date)!.slots.find((s) => s.left > 0)!;
  const booking = createBooking(1, { placeId: 5, date, time: slot.time, party: 3, contactName: "Traveler" });
  // SQLite stamps the record with its own UTC clock.
  const start = booking.createdAt.slice(0, 10);
  const period = { start, end: addDays(start, 1) };
  assert.equal(revenueSummary(revenueByDay(period)).total, 450);
  cancelBooking(1, booking.ref);
  cancelBooking(1, booking.ref);
  assert.equal(revenueSummary(revenueByDay(period)).total, 0);
  assert.equal(recentBookings(period)[0].commissionCents, 0);
});

test("legacy Paris demo bookings never subtract an unrelated reservation from existing totals", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2024-06-01T12:00:00Z") });
  fixture(t).exec(`
    INSERT INTO place_daily (day,place_id,bookings,commission_cents) VALUES ('2024-06-01',5,1,450);
    INSERT INTO bookings (user_id,ref,place_id,kind,date,commission_cents,created_at)
      VALUES (1,'WF-DEMO42',5,'table','2024-06-11',300,'2024-06-01 10:00:00');
  `);
  assert.equal(cancelBooking(1, "WF-DEMO42").status, "canceled");
  const [day] = revenueByDay(reportingPeriod(1));
  assert.deepEqual([day.bookings, day.total], [1, 450]);
});

test("a failed ledger reversal leaves the original reservation confirmed", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2024-06-01T12:00:00Z") });
  fixture(t).exec(`
    INSERT INTO place_daily (day,place_id,bookings,commission_cents) VALUES ('2024-06-01',5,1,450);
    INSERT INTO bookings (user_id,ref,place_id,kind,date,commission_cents,created_at)
      VALUES (1,'WF-123456',5,'table','2024-06-11',450,'2024-06-01 10:00:00');
    CREATE TRIGGER reject_update BEFORE UPDATE ON place_daily BEGIN SELECT RAISE(ABORT, 'ledger unavailable'); END;
  `);
  assert.throws(() => cancelBooking(1, "WF-123456"), /ledger unavailable/);
  const [booking] = recentBookings(reportingPeriod(1));
  assert.deepEqual([booking.status, booking.commissionCents], ["confirmed", 450]);
});

test("directory stats count verified paid listings and campaigns active today only", (t) => {
  fixture(t).exec(`
    INSERT INTO businesses (user_id,place_id,contact_name,status,tier) VALUES
      (1,1,'Owner','verified','insights'), (1,4,'Owner','pending','pro');
    INSERT INTO campaigns (business_id,place_id,name,daily_budget_cents,cpc_cents,starts_at,ends_at) VALUES
      (1,1,'Today',500,50,date('now'),date('now')),
      (1,1,'Future',500,50,date('now','+1 day'),NULL),
      (1,1,'Expired',500,50,date('now','-2 days'),date('now','-1 day'));
  `);
  assert.deepEqual(businessDirectoryStats(), { claimed: 2, verified: 1, pro: 0, insights: 1, activeCampaigns: 1 });
});

test("AI estimates exclude local usage, bound the window and signal invalid rates", (t) => {
  fixture(t).exec(`
    INSERT INTO ai_events (feature,provider,input_tokens,output_tokens,created_at) VALUES
      ('plan','local',500000,20000,'2024-03-01'), ('plan','claude',250000,50000,'2024-03-01'),
      ('plan','claude',1000000,50000,'2024-03-02');
  `);
  process.env.AI_COST_INPUT_PER_MTOK = "4";
  process.env.AI_COST_OUTPUT_PER_MTOK = "20";
  const period = { start: "2024-03-01", end: "2024-03-02" };
  const cost = aiCostEstimate(period);
  assert.deepEqual([cost.calls, cost.claudeCalls, cost.cents], [2, 1, 200]);
  process.env.AI_COST_INPUT_PER_MTOK = "-1";
  assert.equal(aiCostEstimate(period).cents, null);
});
