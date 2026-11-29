import net from "node:net";

const [port, ...workers] = process.argv.slice(2).map(Number);
let next = 0;

net
  .createServer((client) => {
    const worker = net.connect({ port: workers[next++ % workers.length], host: "127.0.0.1" });
    client.on("error", () => worker.destroy());
    worker.on("error", () => client.destroy());
    client.pipe(worker).pipe(client);
  })
  .listen({ port, host: "::", ipv6Only: false });
