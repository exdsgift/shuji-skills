import express from "express";
import { placeOrder } from "./orders.js";

const app = express();
app.use(express.json());
app.get("/products", (req, res) => res.json([]));
app.post("/orders", async (req, res) => res.json(await placeOrder(req.body)));
app.listen(3000);
