import { createRoot } from "react-dom/client";

const api = "/api";
export const loadProducts = () => fetch(`${api}/products`).then((r) => r.json());
export const order = (body) => fetch(`${api}/orders`, { method: "POST", body: JSON.stringify(body) });
createRoot(document.getElementById("root")).render(null);
