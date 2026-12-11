// Importa a função logSearch para guardar o histórico de pesquisas no Firestore
const { logSearch } = require("./firebase");

// Lê a chave genérica e identifica automaticamente a qual provedor pertence pelo prefixo
const rawGroqOrOpenAI = (process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || "").trim();
// Chaves da Groq começam por "gsk_"
const groqKey = rawGroqOrOpenAI.startsWith("gsk_") ? rawGroqOrOpenAI : "";
// Chaves da OpenAI começam por "sk-", excluindo "sk-or-" (OpenRouter)
const openAIKey =
  rawGroqOrOpenAI.startsWith("sk-") && !rawGroqOrOpenAI.startsWith("sk-or-")
    ? rawGroqOrOpenAI
    : "";
// Lê a chave específica do Google Gemini nas variáveis de ambiente do Netlify
const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
// Lê a chave do OpenRouter (ou deteta-a caso tenha sido colocada na variável genérica)
const openRouterKey = (
  process.env.OPENROUTER_API_KEY ||
  (rawGroqOrOpenAI.startsWith("sk-or-") ? rawGroqOrOpenAI : "")
).trim();
// Define o provedor preferencial ("auto" usa a ordem padrão de failover)
const preferredProvider = (process.env.AI_PROVIDER || "auto").trim().toLowerCase();

// Catálogo dos provedores de IA suportados pela função serverless no Netlify
const PROVIDERS = {
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    type: "gemini-native", // Formato nativo da API REST do Google Gemini
    supportsVision: true,
    apiKey: geminiKey,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: {
      balanced: ["gemini-2.5-flash", "gemini-2.5-flash-lite"],
      deep: ["gemini-2.5-flash", "gemini-2.5-flash-lite"],
      creative: ["gemini-2.5-flash", "gemini-2.5-flash-lite"],
      fast: ["gemini-2.5-flash-lite", "gemini-2.5-flash"]
    },
    visionModels: ["gemini-2.5-flash", "gemini-2.5-flash-lite"]
  },
  groq: {
    id: "groq",
    name: "Groq LPU",
    type: "openai-compatible", // Segue o padrão OpenAI Chat Completions
    supportsVision: true,
    apiKey: groqKey,
    baseUrl: "https://api.groq.com/openai/v1",
    models: {
      balanced: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "qwen/qwen3-32b"],
      deep: ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "qwen/qwen3-32b"],
      creative: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "qwen/qwen3-32b"],
      fast: ["llama-3.1-8b-instant", "qwen/qwen3-32b", "openai/gpt-oss-20b"]
    },
    visionModels: [] // Preenchido automaticamente durante a descoberta de modelos
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter Free",
    type: "openai-compatible",
    supportsVision: false,
    apiKey: openRouterKey,
    baseUrl: "https://openrouter.ai/api/v1",
    models: {
      balanced: ["meta-llama/llama-3.3-70b-instruct:free", "google/gemma-3-27b-it:free"],
      deep: ["meta-llama/llama-3.3-70b-instruct:free", "google/gemma-3-27b-it:free"],
      creative: ["meta-llama/llama-3.3-70b-instruct:free", "google/gemma-3-27b-it:free"],
      fast: ["google/gemma-3-27b-it:free", "meta-llama/llama-3.3-70b-instruct:free"]
    },
    visionModels: []
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    type: "openai-compatible",
    supportsVision: true,
    apiKey: openAIKey,
    baseUrl: "https://api.openai.com/v1",
    models: {
      balanced: ["gpt-4.1-mini", "gpt-4o-mini"],
      deep: ["gpt-4.1", "gpt-4.1-mini"],
      creative: ["gpt-4.1-mini", "gpt-4o-mini"],
      fast: ["gpt-4o-mini", "gpt-4.1-mini"]
    },
    visionModels: ["gpt-4o-mini", "gpt-4.1-mini"]
  }
};

// Parâmetros de temperatura (criatividade) e limite de tokens para cada modo do chat
const MODE_CONFIG = {
  balanced: { temperature: 0.35, maxTokens: 2048 },
  deep: { temperature: 0.15, maxTokens: 2600 },
  creative: { temperature: 0.85, maxTokens: 2200 },
  fast: { temperature: 0.3, maxTokens: 1400 }
};

// Sobrescreve a temperatura quando o utilizador está num módulo especializado
const TOOL_TEMP_OVERRIDES = {
  codigo: 0.15,
  terminal: 0.12,
  resumo: 0.2,
  arquivos: 0.2,
  ideias: 0.85
};

// Regras de sistema anexadas a todos os pedidos para garantir idioma, contexto e leitura visual
const CLEAN_FORMAT_RULE =
  "REGRAS OBRIGATÓRIAS:\n" +
  "1. Responda sempre em português do Brasil com clareza, precisão e Markdown limpo.\n" +
  "2. CONTEXTO DA CONVERSA: Leia SEMPRE as mensagens anteriores antes de responder.\n" +
  "3. ANÁLISE DE IMAGENS E VÍDEO: Quando o usuário enviar uma foto ou quadro de câmera, identifique detalhes visuais e responda diretamente à pergunta.";

// Guarda a promessa de descoberta de modelos para reutilizar enquanto a função estiver quente (warm) na nuvem
let discoveryPromise = null;

// Pontua os modelos Gemini disponíveis para priorizar os mais rápidos e estáveis (Flash/Pro)
function scoreGeminiModel(id) {
  const lower = id.toLowerCase();
  let score = 0;
  if (lower.includes("flash")) score += 50;
  if (lower.includes("pro")) score += 30;
  if (lower.includes("lite")) score += 10;
  if (lower.includes("latest")) score += 15;
  if (lower.includes("exp") || lower.includes("preview")) score -= 5;
  if (lower.includes("thinking")) score -= 10;
  return score;
}

// Consulta as APIs do Gemini e da Groq para descobrir dinamicamente quais modelos estão ativos na conta
async function discoverProviderModels() {
  if (PROVIDERS.gemini.apiKey) {
    try {
      const url = `${PROVIDERS.gemini.baseUrl}/models?key=${encodeURIComponent(PROVIDERS.gemini.apiKey)}`;
      const res = await fetch(url);
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.models)) {
        const validGemini = data.models
          .filter(m => {
            const methods = m.supportedGenerationMethods || [];
            const id = (m.name || "").replace(/^models\//, "").toLowerCase();
            if (!methods.includes("generateContent")) return false;
            if (!id.includes("gemini")) return false;
            if (/embedding|imagen|veo|tts|audio|aqa|robotics|computer-use/.test(id)) return false;
            return true;
          })
          .map(m => (m.name || "").replace(/^models\//, ""))
          .sort((a, b) => scoreGeminiModel(b) - scoreGeminiModel(a));

        if (validGemini.length > 0) {
          const topList = validGemini.slice(0, 6);
          PROVIDERS.gemini.models.balanced = topList;
          PROVIDERS.gemini.models.deep = topList;
          PROVIDERS.gemini.models.creative = topList;
          PROVIDERS.gemini.models.fast = topList;
          PROVIDERS.gemini.visionModels = topList;
        }
      }
    } catch {}
  }

  if (PROVIDERS.groq.apiKey) {
    try {
      const res = await fetch(`${PROVIDERS.groq.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${PROVIDERS.groq.apiKey}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.data)) {
        const allGroq = data.data
          .map(m => m.id)
          .filter(id => id && !/whisper|tts|guard|prompt-guard|orpheus|playai/i.test(id));
        const visionGroq = allGroq.filter(id => /vision|llama-4|scout|maverick|multimodal/i.test(id));
        const textGroq = allGroq.filter(id => !/vision/i.test(id));

        if (textGroq.length > 0) {
          const prioritizedText = [
            ...textGroq.filter(id => /llama-3\.3|gpt-oss-120b|qwen3/i.test(id)),
            ...textGroq.filter(id => !/llama-3\.3|gpt-oss-120b|qwen3/i.test(id))
          ].slice(0, 6);

          PROVIDERS.groq.models.balanced = prioritizedText;
          PROVIDERS.groq.models.deep = prioritizedText;
          PROVIDERS.groq.models.creative = prioritizedText;
          PROVIDERS.groq.models.fast = prioritizedText;
        }
        PROVIDERS.groq.visionModels = visionGroq;
        PROVIDERS.groq.supportsVision = visionGroq.length > 0;
      }
    } catch {}
  }
}

// Garante que a lista de modelos foi carregada antes de montar a fila de execução
async function ensureModelsDiscovered() {
  if (!discoveryPromise) {
    discoveryPromise = discoverProviderModels();
  }
  await discoveryPromise;
}

// Valida se o objeto da imagem recebida tem mimeType de imagem e dados em Base64
function sanitizeImagePayload(image) {
  if (!image || typeof image !== "object") return null;
  const mimeType = typeof image.mimeType === "string" ? image.mimeType.trim() : "";
  const data = typeof image.data === "string" ? image.data.trim() : "";
  if (!mimeType.startsWith("image/") || !data) return null;
  return { mimeType, data };
}

// Constrói a fila ordenada de modelos candidatos (se houver imagem, filtra apenas modelos com visão)
function buildCandidateQueue(mode = "balanced", requireVision = false) {
  const safeMode = MODE_CONFIG[mode] ? mode : "balanced";
  const defaultOrder = ["gemini", "groq", "openrouter", "openai"];
  const providerOrder =
    preferredProvider !== "auto" && PROVIDERS[preferredProvider]
      ? [preferredProvider, ...defaultOrder.filter(p => p !== preferredProvider)]
      : defaultOrder;

  const customModel = (process.env.AI_MODEL || "").trim();
  const queue = [];

  for (const pid of providerOrder) {
    const prov = PROVIDERS[pid];
    if (!prov || !prov.apiKey) continue;
    if (requireVision && (!prov.supportsVision || !prov.visionModels?.length)) continue;

    const baseList = requireVision
      ? prov.visionModels
      : prov.models[safeMode] || prov.models.balanced;

    const list = [...baseList];
    if (!requireVision && customModel && pid === providerOrder[0] && !list.includes(customModel)) {
      list.unshift(customModel);
    }

    for (const model of list) {
      queue.push({ provider: prov, model });
    }
  }
  return queue;
}

// Monta a instrução de sistema completa (prompt do módulo + regras fixas + memória + data/hora atual)
function buildSystemInstruction({ systemPrompt, userMemory = "" }) {
  const nowRef = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo"
  }).format(new Date());

  const memoryBlock =
    typeof userMemory === "string" && userMemory.trim()
      ? `\n\nPREFERÊNCIAS SALVAS DO USUÁRIO:\n${userMemory.trim().slice(0, 600)}`
      : "";

  return (
    `${systemPrompt || "Você é a NEXUS, uma central de inteligência artificial avançada em português."}\n\n` +
    `${CLEAN_FORMAT_RULE}${memoryBlock}\n\n` +
    `REFERÊNCIA DE DATA/HORA: ${nowRef}`
  );
}

// Filtra e normaliza as últimas 16 mensagens do histórico, evitando mensagens consecutivas do mesmo autor
function normalizeHistory(history = [], currentMessage = "") {
  if (!Array.isArray(history)) return [];
  const cleaned = history
    .filter(
      item =>
        item &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string" &&
        item.content.trim().length > 0 &&
        !item.isError
    )
    .slice(-16)
    .map(item => ({ role: item.role, content: item.content.trim() }));

  // Remove a mensagem atual do fim do histórico se ela já vier incluída pelo cliente
  const trimmedCurrent = currentMessage.trim();
  if (
    cleaned.length > 0 &&
    cleaned[cleaned.length - 1].role === "user" &&
    cleaned[cleaned.length - 1].content === trimmedCurrent
  ) {
    cleaned.pop();
  }

  // Junta mensagens seguidas com o mesmo role (user+user ou assistant+assistant)
  const merged = [];
  for (const item of cleaned) {
    if (merged.length > 0 && merged[merged.length - 1].role === item.role) {
      merged[merged.length - 1].content += `\n${item.content}`;
    } else {
      merged.push(item);
    }
  }
  return merged;
}

// Escolhe a temperatura final com base no modo e no módulo ativo
function resolveTemperature(mode, toolId) {
  if (mode === "creative") return 0.85;
  if (mode === "deep") return 0.15;
  if (TOOL_TEMP_OVERRIDES[toolId] !== undefined) return TOOL_TEMP_OVERRIDES[toolId];
  return (MODE_CONFIG[mode] || MODE_CONFIG.balanced).temperature;
}

// Formata a resposta HTTP no padrão exigido pelas Netlify Functions (statusCode, headers CORS e body JSON)
function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    },
    body: JSON.stringify(payload)
  };
}

// Ponto de entrada principal da função serverless no Netlify (/.netlify/functions/chat)
export async function handler(event) {
  // Responde a requisições preflight CORS dos navegadores
  if (event.httpMethod === "OPTIONS") {
    return jsonResponse(204, {});
  }

  // Aceita apenas pedidos HTTP POST
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { error: "Método não permitido." });
  }

  try {
    await ensureModelsDiscovered();

    // Extrai os dados enviados pelo frontend no corpo da requisição
    const body = JSON.parse(event.body || "{}");
    const {
      message = "",
      image = null,
      systemPrompt,
      history = [],
      toolId = "chat",
      aiMode = "balanced",
      userMemory = "",
      userId = "anonimo",
      userName = "Visitante"
    } = body;

    const safeImage = sanitizeImagePayload(image);
    // Define um texto padrão caso o utilizador envie apenas uma foto sem escrever nada
    const finalMessage =
      typeof message === "string" && message.trim()
        ? message.trim()
        : safeImage
          ? "Analise esta imagem e diga o que aparece nela com detalhes."
          : "";

    if (!finalMessage) {
      return jsonResponse(400, { error: "Envie uma mensagem ou uma imagem válida." });
    }

    // Regista o prompt no Firebase Firestore em segundo plano (sem bloquear a resposta)
    logSearch({
      userId,
      userName,
      toolId,
      prompt: finalMessage
    }).catch(err => {
      console.warn("[Firestore] Falha ao registar pesquisa:", err.message);
    });

    const queue = buildCandidateQueue(aiMode, Boolean(safeImage));
    if (!queue.length) {
      return jsonResponse(500, {
        error: safeImage
          ? "Nenhum provedor com visão configurado nas variáveis de ambiente do Netlify (GEMINI_API_KEY ou GROQ_API_KEY)."
          : "Nenhuma chave de API configurada nas variáveis de ambiente do Netlify (GEMINI_API_KEY ou GROQ_API_KEY)."
      });
    }

    const modeCfg = MODE_CONFIG[aiMode] || MODE_CONFIG.balanced;
    const temperature = resolveTemperature(aiMode, toolId);
    const systemInstruction = buildSystemInstruction({ systemPrompt, userMemory });
    const safeHistory = normalizeHistory(history, finalMessage);
    const enableSearch = !safeImage && !["codigo", "terminal", "arquivos", "live"].includes(toolId);

    let lastError = null;

    // Percorre a fila de modelos até um deles responder com sucesso (Failover)
    for (const candidate of queue) {
      try {
        if (candidate.provider.type === "gemini-native") {
          const userParts = [{ text: finalMessage }];
          if (safeImage) {
            userParts.push({
              inline_data: { mime_type: safeImage.mimeType, data: safeImage.data }
            });
          }

          const contents = [
            ...safeHistory.map(item => ({
              role: item.role === "assistant" ? "model" : "user",
              parts: [{ text: item.content }]
            })),
            { role: "user", parts: userParts }
          ];

          // Função interna que chama a API do Gemini com ou sem Google Search ativado
          const runGemini = async withSearch => {
            const reqBody = {
              system_instruction: { parts: [{ text: systemInstruction }] },
              contents,
              generationConfig: {
                temperature,
                maxOutputTokens: modeCfg.maxTokens
              }
            };
            if (withSearch) {
              reqBody.tools = [{ google_search: {} }];
            }
            const url = `${candidate.provider.baseUrl}/models/${encodeURIComponent(
              candidate.model
            )}:generateContent?key=${encodeURIComponent(candidate.provider.apiKey)}`;
            return fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(reqBody)
            });
          };

          let resp = await runGemini(enableSearch);
          let usedSearch = enableSearch;

          // Se falhar com erro 400 usando Google Search, repete a chamada sem pesquisa web
          if (!resp.ok && resp.status === 400 && enableSearch) {
            resp = await runGemini(false);
            usedSearch = false;
          }

          const data = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            lastError = new Error(data?.error?.message || `HTTP ${resp.status}`);
            continue;
          }

          const reply = (data?.candidates?.[0]?.content?.parts || [])
            .map(p => p.text || "")
            .join("")
            .trim();

          if (!reply) {
            lastError = new Error(`Modelo ${candidate.model} não retornou texto.`);
            continue;
          }

          const sources = [];
          if (safeImage) sources.push(toolId === "live" ? "Câmera Ao Vivo" : "Visão IA");
          if (usedSearch) sources.push("Google Search");

          return jsonResponse(200, {
            reply,
            model: candidate.model,
            provider: candidate.provider.name,
            sources
          });
        } else {
          // Chamada para provedores compatíveis com OpenAI (Groq, OpenRouter, OpenAI)
          const userContent = safeImage
            ? [
                { type: "text", text: finalMessage },
                {
                  type: "image_url",
                  image_url: { url: `data:${safeImage.mimeType};base64,${safeImage.data}` }
                }
              ]
            : finalMessage;

          const headers = {
            "Content-Type": "application/json",
            Authorization: `Bearer ${candidate.provider.apiKey}`
          };
          if (candidate.provider.id === "openrouter") {
            headers["HTTP-Referer"] = process.env.URL || "https://nexus.netlify.app";
            headers["X-Title"] = "NEXUS AI Central";
          }

          const resp = await fetch(`${candidate.provider.baseUrl}/chat/completions`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              model: candidate.model,
              messages: [
                { role: "system", content: systemInstruction },
                ...safeHistory,
                { role: "user", content: userContent }
              ],
              temperature,
              max_tokens: modeCfg.maxTokens
            })
          });

          const data = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            lastError = new Error(data?.error?.message || `HTTP ${resp.status}`);
            continue;
          }

          const reply = data?.choices?.[0]?.message?.content?.trim() || "";
          if (!reply) {
            lastError = new Error(`Modelo ${candidate.model} não retornou texto.`);
            continue;
          }

          const sources = [];
          if (safeImage) sources.push(toolId === "live" ? "Câmera Ao Vivo" : "Visão IA");

          return jsonResponse(200, {
            reply,
            model: candidate.model,
            provider: candidate.provider.name,
            sources
          });
        }
      } catch (err) {
        lastError = err;
      }
    }

    return jsonResponse(500, {
      error: lastError?.message || "Todos os provedores de IA falharam."
    });
  } catch (err) {
    return jsonResponse(500, {
      error: err.message || "Erro interno na função do Netlify."
    });
  }
}
```[cite: 10]

---

### 2. `netlify/functions/firebase.js`

```javascript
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