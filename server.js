const WebSocket = require("ws");

// Create WebSocket server
const wss = new WebSocket.Server({ port: 8080 });
console.log("WebSocket server started on ws://localhost:8080");

// Global stats
let appInstallCount = 0;
let compressionCount = 0;

const clients = new Map();

function broadcastStats() {
  for (const [clientId, clientData] of clients.entries()) {
    if (clientData.ws.readyState === WebSocket.OPEN) {
      const stats = {
        type: "statsUpdate",
        clientId,
        personalAppInstalls: clientData.appInstallCount,
        personalCompressions: clientData.compressionCount,
        globalAppInstalls: appInstallCount,
        globalCompressions: compressionCount,
        totalClients: clients.size,
        timestamp: new Date().toISOString(),
      };
      clientData.ws.send(JSON.stringify(stats));
    }
  }
}

wss.on("connection", (ws, req) => {
  const clientIp = req.socket.remoteAddress;
  console.log(`New client connected from ${clientIp}`);

  ws.on("message", (message) => {
    try {
      const data = JSON.parse(message);
      console.log("Received:", data);

      if (!data.clientId) {
        return;
      }

      // Register new client if needed
      if (!clients.has(data.clientId)) {
        clients.set(data.clientId, {
          ws,
          appInstallCount: 0,
          compressionCount: 0,
        });
      }

      const clientData = clients.get(data.clientId);

      switch (data.type) {
        case "hello":
          ws.send(
            JSON.stringify({
              type: "welcome",
              clientId: data.clientId,
              message: "Connected with persistent ID",
              timestamp: new Date().toISOString(),
            })
          );
          broadcastStats();
          break;

        case "appInstallSuccess":
          clientData.appInstallCount++;
          appInstallCount++;
          broadcastStats(); // real-time update
          break;

        case "compressionSuccess":
          {
            const files = data.filesCompressed || 1;
            clientData.compressionCount += files;
            compressionCount += files;

            // Notify client if limit reached
            if (clientData.compressionCount >= 5) {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: "compressionLimitReached",
                    message:
                      "You have reached the free limit of 5 compressions",
                    clientId: data.clientId,
                    compressionCount: clientData.compressionCount,
                    timestamp: new Date().toISOString(),
                  })
                );
              }
            }

            broadcastStats(); // real-time update
          }
          break;

        case "getStats":
          if (ws.readyState === WebSocket.OPEN) {
            const stats = {
              type: "statsUpdate",
              clientId: data.clientId,
              personalAppInstalls: clientData.appInstallCount,
              personalCompressions: clientData.compressionCount,
              globalAppInstalls: appInstallCount,
              globalCompressions: compressionCount,
              totalClients: clients.size,
              timestamp: new Date().toISOString(),
            };
            ws.send(JSON.stringify(stats));
          }
          break;

        default:
          break;
      }
    } catch (error) {}
  });

  ws.on("close", () => {
    // Optional: Remove client from map to free memory
    for (const [id, clientData] of clients.entries()) {
      if (clientData.ws === ws) {
        clients.delete(id);
        break;
      }
    }
  });

  ws.on("error", (error) => {
    console.error("WebSocket error:", error);
  });
});
