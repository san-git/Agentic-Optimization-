import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const page = readFileSync(new URL("index.html", import.meta.url));

createServer((request, response) => {
  if (request.url.split("?")[0] !== "/") {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
}).listen(process.env.PORT ?? 3000);
