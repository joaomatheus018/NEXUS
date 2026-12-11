const admin = require("firebase-admin");

function normalizePrivateKey(rawKey) {
  if (!rawKey) return "";
  let key = String(rawKey).trim();
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, "\n").replace(/\r\n/g, "\n").trim();
}

function getDb() {
  if (!admin.apps.length) {
    const projectId = (process.env.FIREBASE_PROJECT_ID || "").trim();
    const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || "").trim();
    const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);

    if (!projectId || !clientEmail || !privateKey) {
      throw new Error("Variáveis do Firebase Admin não configuradas.");
    }

    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey
      })
    });
  }

  return admin.firestore();
}

async function logSearch({
  userId = "anonimo",
  userName = "Visitante",
  toolId = "chat",
  prompt = ""
}) {
  const db = getDb();

  await db.collection("search_logs").add({
    userId,
    userName,
    toolId,
    prompt: String(prompt || "").slice(0, 2000),
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });
}

module.exports = { getDb, logSearch };