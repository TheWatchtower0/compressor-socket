const WebSocket = require("ws");
const url = require("url");

const wss = new WebSocket.Server({ port: process.env.PORT || 8080 });
console.log("WebSocket server started on ws://localhost:8080");

const BACKEND_URL = "https://videocompressor.thewatchtower.ae/";

const clients = new Map();

function broadcastStats(
  appInstallCount,
  compressionCount,
  personalCompressions
) {
  for (const [clientId, clientData] of clients.entries()) {
    if (clientData.ws.readyState === WebSocket.OPEN) {
      const stats = {
        type: "statsUpdate",
        clientId,
        personalCompressions: personalCompressions,
        globalAppInstalls: appInstallCount,
        globalCompressions: compressionCount,
        timestamp: new Date().toISOString(),
      };
      clientData.ws.send(JSON.stringify(stats));
    }
  }
}

wss.on("connection", (ws, req) => {
  const { client_id, user_id } = url.parse(req.url, true).query;
  ws.client_id = client_id;
  ws.user_id = user_id;

  clients.set(client_id, {
    ws: ws,
    user_id: user_id,
  });

  ws.on("message", async (message) => {
    const client_id = ws.client_id;
    const user_id = ws.user_id;
    const data = JSON.parse(message);
    try {
      switch (data.type) {
        case "appInstallSuccess":
          try {
            const response = await fetch(`${BACKEND_URL}/api/log/app-install`, {
              method: "PUT",
              headers: {
                "content-type": "application/json",
              },
              body: JSON.stringify({ client_id, user_id }),
            });

            const data = await response.json();

            broadcastStats(
              data.appInstallCount,
              data.compressionCount,
              data.personalCompressions
            );
          } catch (error) {
            console.error(error, "appInstallSuccess");
          }
          break;

        case "compressionSuccess":
          {
            try {
              const response = await fetch(
                `${BACKEND_URL}/api/log/compression`,
                {
                  method: "PUT",
                  headers: {
                    "content-type": "application/json",
                  },
                  body: JSON.stringify({ ...data, client_id, user_id }),
                }
              );

              const responseData = await response.json();

              broadcastStats(
                responseData.appInstallCount,
                responseData.compressionCount,
                responseData.personalCompressions
              );
            } catch (e) {
              console.error("Error in compressionSuccess:", e);
            }
          }
          break;

        case "getStats":
          if (ws.readyState === WebSocket.OPEN) {
            const response = await fetch(
              `${BACKEND_URL}/api/stats?userId=${user_id}`
            );

            const { data: responseData } = await response.json();

            const stats = {
              type: "statsUpdate",
              client_id: ws.client_id,
              globalAppInstalls: responseData.appInstalls,
              globalCompressions: responseData.videosCompressed,
              personalCompressions: responseData.clientCompressions || 0,
              timestamp: new Date().toISOString(),
            };
            ws.send(JSON.stringify(stats));
          }
          break;
      }
    } catch (error) {}
  });

  ws.on("close", () => {
    clients.delete(client_id);
  });

  ws.on("error", (error) => {
    clients.delete(client_id);
  });
});
