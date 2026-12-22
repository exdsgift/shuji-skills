export async function chargeCard(card, cents) {
  const res = await fetch(`${process.env.PAYMENT_API_URL}/charges`, { method: "POST", body: JSON.stringify({ card, cents }) });
  if (!res.ok) throw new Error("payment failed");
}
