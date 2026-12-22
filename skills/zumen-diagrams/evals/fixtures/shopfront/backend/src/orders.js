import pg from "pg";
import { chargeCard } from "./payments.js";
import { sendReceipt } from "./mailer.js";
import { toCents } from "shopfront-money";

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export async function placeOrder(order) {
  await chargeCard(order.card, toCents(order.total));
  const { rows } = await db.query("INSERT INTO orders (email, total) VALUES ($1, $2) RETURNING id", [order.email, order.total]);
  await sendReceipt(order.email, rows[0].id);
  return rows[0];
}
