// Importa o SDK administrativo oficial do Firebase para ambientes Node.js (servidor e serverless)
const admin = require("firebase-admin");

// Limpa e formata a chave privada (FIREBASE_PRIVATE_KEY) vinda do ficheiro .env ou do painel do Netlify
function normalizePrivateKey(rawKey) {
  if (!rawKey) return "";
  let key = String(rawKey).trim();
  // Remove aspas simples ou duplas externas caso tenham sido copiadas junto com a chave
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }
  // Converte "\n" literais (texto) em quebras de linha reais exigidas pelo certificado criptográfico
  return key.replace(/\\n/g, "\n").replace(/\r\n/g, "\n").trim();
}

// Inicializa o Firebase Admin uma única vez (padrão Singleton) e devolve a instância do Firestore
function getDb() {
  // Verifica se já existe uma instância inicializada para evitar erro de duplicação
  if (!admin.apps.length) {
    const projectId = (process.env.FIREBASE_PROJECT_ID || "").trim();
    const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || "").trim();
    const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);

    // Garante que todas as credenciais obrigatórias da conta de serviço existem
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error("Variáveis do Firebase Admin não configuradas.");
    }

    // Autentica a aplicação com as credenciais da conta de serviço do Firebase
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey
      })
    });
  }

  // Retorna o cliente da base de dados Cloud Firestore
  return admin.firestore();
}

// Grava um novo documento na coleção "search_logs" do Firestore sempre que alguém envia uma pergunta à IA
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
    // Limita o tamanho do prompt guardado a 2000 caracteres para poupar armazenamento
    prompt: String(prompt || "").slice(0, 2000),
    // Guarda a data e hora exatas geradas pelos servidores do Google
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });
}

// Exporta as funções para serem usadas tanto pelo server.js local como pela função chat.js do Netlify
module.exports = { getDb, logSearch };