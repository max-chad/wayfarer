import type Database from "better-sqlite3";

/** Call inside the booking transaction, using the same UTC day for creation and reversal. */
export function countBooking(conn: Database.Database, id: number | bigint) {
  conn.prepare(
    `INSERT INTO place_daily (place_id, day, bookings, commission_cents)
     SELECT place_id, substr(created_at, 1, 10), 1, commission_cents FROM bookings WHERE id = ?
     ON CONFLICT(place_id, day) DO UPDATE SET bookings = bookings + 1,
       commission_cents = commission_cents + excluded.commission_cents`
  ).run(id);
}
