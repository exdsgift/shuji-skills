import express from "express";
import { createClient } from "redis";

const queue = createClient({ url: process.env.QUEUE_URL });
await queue.connect();
const app = express();
app.use(express.json());
app.post("/events", async (req, res) => {
  await queue.lPush("events", JSON.stringify(req.body));
  res.status(202).end();
});
app.listen(3000);
