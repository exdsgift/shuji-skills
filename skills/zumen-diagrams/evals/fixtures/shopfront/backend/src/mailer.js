export async function sendReceipt(email, orderId) {
  await fetch(`${process.env.MAIL_API_URL}/messages`, { method: "POST", body: JSON.stringify({ to: email, template: "receipt", orderId }) });
}
