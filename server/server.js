// Importa módulos nativos e o framework Express para o servidor local
const path = require("path");
const express = require("express");

// Carrega as variáveis de ambiente (.env) antes de inicializar o Firebase
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

// Importa a função responsável por guardar o registo (log) das pesquisas no Firestore
const { logSearch } = require("../netlify/functions/firebase");

// Inicializa a aplicação Express e define a porta padrão (3000 se não houver outra no .env)
const app = express();
const PORT = process.env.PORT || 3000;
// Guarda o caminho da pasta raiz do projeto (um nível acima de /server)
const rootDir = path.resolve(__dirname, "..");

// Permite receber JSON até 15 MB (necessário para imagens/frames em Base64)
app.use(express.json({ limit: "15mb" }));

// Serve os arquivos estáticos do frontend (HTML, CSS, JS, assets)
app.use(express.static(rootDir));

// =========================================
// CONFIGURAÇÃO MULTI-PROVEDOR (GEMINI + GROQ + OPENROUTER + OPENAI)
// =========================================

// Lê a chave genérica e identifica automaticamente a que serviço pertence pelo prefixo
const rawGroqOrOpenAI = (process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || "").trim();
// Chaves da Groq começam sempre por "gsk_"
const groqKey = rawGroqOrOpenAI.startsWith("gsk_") ? rawGroqOrOpenAI : "";
// Chaves da OpenAI começam por "sk-", mas não "sk-or-" (que é do OpenRouter)
const openAIKey =
  rawGroqOrOpenAI.startsWith("sk-") && !rawGroqOrOpenAI.startsWith("sk-or-")
    ? rawGroqOrOpenAI
    : "";
// Lê a chave específica do Google Gemini
const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
// Lê a chave do OpenRouter (ou deteta-a caso tenha sido colocada na variável genérica)
const openRouterKey = (
  process.env.OPENROUTER_API_KEY ||
  (rawGroqOrOpenAI.startsWith("sk-or-") ? rawGroqOrOpenAI : "")
).trim();
// Define qual provedor tem prioridade ("auto" tenta Gemini primeiro e faz failover para os outros)
const preferredProvider = (process.env.AI_PROVIDER || "auto").trim().toLowerCase();

// Dicionário central com as configurações, URLs base e listas de modelos de cada provedor de IA
const PROVIDERS = {
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    type: "gemini-native", // Usa o formato de payload nativo da API do Google
    supportsVision: true,
    apiKey: geminiKey,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: {
      balanced: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-2.5-flash"],
      deep: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash"],
      creative: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-2.5-flash"],
      fast: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-2.5-flash"]
    },
    visionModels: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-2.5-flash"]
  },
  groq: {
    id: "groq",
    name: "Groq LPU",
    type: "openai-compatible", // Segue o padrão de API compatível com OpenAI
    supportsVision: true,
    apiKey: groqKey,
    baseUrl: "https://api.groq.com/openai/v1",
    models: {
      balanced: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "qwen/qwen3-32b"],
      deep: ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "qwen/qwen3-32b"],
      creative: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "qwen/qwen3-32b"],
      fast: ["llama-3.1-8b-instant", "qwen/qwen3-32b", "openai/gpt-oss-20b"]
    },
    visionModels: [] // Preenchido dinamicamente pela função discoverProviderModels()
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

// Parâmetros de geração para cada modo da interface (temperatura controla criatividade; maxTokens limita o tamanho)
const MODE_CONFIG = {
  balanced: { temperature: 0.35, maxTokens: 2048 },
  deep: { temperature: 0.15, maxTokens: 2600 },
  creative: { temperature: 0.85, maxTokens: 2200 },
  fast: { temperature: 0.3, maxTokens: 1400 }
};

// Ajustes finos de temperatura por ferramenta (ex: código e terminal usam temperatura baixa para maior precisão)
const TOOL_TEMP_OVERRIDES = {
  codigo: 0.15,
  terminal: 0.12,
  resumo: 0.2,
  arquivos: 0.2,
  ideias: 0.85
};

// Mapa que coloca modelos que falharam em "quarentena" temporária para não atrasar pedidos seguintes
const modelCooldown = new Map();
// Guarda o último provedor e modelo que responderam com sucesso (exibido no Dashboard/Topbar)
let lastActiveInfo = { provider: null, model: null };
// Promessa usada para garantir que a descoberta de modelos corre apenas uma vez no arranque
let discoveryPromise = null;

// =========================================
// DESCOBERTA AUTOMÁTICA DE MODELOS ATIVOS
// =========================================

// Atribui uma pontuação a cada modelo Gemini para ordenar os mais rápidos e estáveis primeiro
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

// Consulta as APIs do Gemini e da Groq no arranque para atualizar a lista real de modelos disponíveis na conta
async function discoverProviderModels() {
  // 1. Descoberta automática de modelos na API do Google Gemini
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
            // Filtra apenas modelos de chat/texto que suportam generateContent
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
          console.log(`[NEXUS Auto-Discovery] Gemini ativos (${validGemini.length}): ${topList.join(", ")}`);
        }
      }
    } catch (err) {
      console.warn("[NEXUS Auto-Discovery] Falha ao listar modelos do Gemini:", err.message);
    }
  }

  // 2. Descoberta automática de modelos de texto e visão na API da Groq
  if (PROVIDERS.groq.apiKey) {
    try {
      const res = await fetch(`${PROVIDERS.groq.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${PROVIDERS.groq.apiKey}` }
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && Array.isArray(data.data)) {
        const allGroq = data.data
          .map(m => m.id)
          // Ignora modelos de áudio/transcrição/moderação
          .filter(id => id && !/whisper|tts|guard|prompt-guard|orpheus|playai/i.test(id));

        // Separa modelos multimodais (visão) dos modelos apenas de texto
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

        console.log(
          `[NEXUS Auto-Discovery] Groq texto: ${PROVIDERS.groq.models.balanced.slice(0, 3).join(", ")}` +
          (visionGroq.length ? ` | Groq visão: ${visionGroq.join(", ")}` : " | Groq visão: nenhum")
        );
      }
    } catch (err) {
      console.warn("[NEXUS Auto-Discovery] Falha ao listar modelos da Groq:", err.message);
    }
  }
}

// Garante que a descoberta de modelos já terminou antes de processar qualquer pedido
async function ensureModelsDiscovered() {
  if (!discoveryPromise) {
    discoveryPromise = discoverProviderModels();
  }
  await discoveryPromise;
}

// Verifica se um modelo específico está temporariamente bloqueado por erro/limite recente
function isModelInCooldown(key) {
  const until = modelCooldown.get(key);
  if (!until) return false;
  if (Date.now() > until) {
    modelCooldown.delete(key);
    return false;
  }
  return true;
}

// Coloca um modelo em cooldown durante "ms" milissegundos (padrão: 2 minutos)
function markModelCooldown(key, ms = 120_000) {
  modelCooldown.set(key, Date.now() + ms);
}

// Valida e limpa o objeto da imagem enviada pelo frontend (mimeType e string Base64)
function sanitizeImagePayload(image) {
  if (!image || typeof image !== "object") return null;
  const mimeType = typeof image.mimeType === "string" ? image.mimeType.trim() : "";
  const data = typeof image.data === "string" ? image.data.trim() : "";
  if (!mimeType.startsWith("image/") || !data) return null;
  return { mimeType, data };
}

// Monta a fila ordenada de provedores e modelos candidatos para responder ao pedido (sistema de failover)
function buildCandidateQueue(mode = "balanced", requireVision = false) {
  const safeMode = MODE_CONFIG[mode] ? mode : "balanced";
  const defaultOrder = ["gemini", "groq", "openrouter", "openai"];

  // Se o utilizador definiu um provedor preferido no .env, coloca-o em primeiro lugar na fila
  const providerOrder =
    preferredProvider !== "auto" && PROVIDERS[preferredProvider]
      ? [preferredProvider, ...defaultOrder.filter(p => p !== preferredProvider)]
      : defaultOrder;

  const customModel = (process.env.AI_MODEL || "").trim();
  const queue = [];

  for (const pid of providerOrder) {
    const prov = PROVIDERS[pid];
    // Ignora provedores sem chave configurada ou sem suporte a visão (quando há imagem)
    if (!prov || !prov.apiKey) continue;
    if (requireVision && (!prov.supportsVision || !prov.visionModels?.length)) continue;

    const baseList = requireVision
      ? prov.visionModels
      : prov.models[safeMode] || prov.models.balanced;

    const list = [...baseList];
    // Se houver um AI_MODEL personalizado no .env, dá-lhe prioridade máxima
    if (!requireVision && customModel && pid === providerOrder[0] && !list.includes(customModel)) {
      list.unshift(customModel);
    }

    for (const model of list) {
      const cacheKey = `${pid}:${model}`;
      if (!isModelInCooldown(cacheKey)) {
        queue.push({ provider: prov, model, cacheKey });
      }
    }
  }

  // Se todos os modelos estiverem em cooldown, limpa o bloqueio e tenta novamente para não deixar o utilizador sem resposta
  if (queue.length === 0) {
    modelCooldown.clear();
    for (const pid of providerOrder) {
      const prov = PROVIDERS[pid];
      if (!prov || !prov.apiKey) continue;
      if (requireVision && (!prov.supportsVision || !prov.visionModels?.length)) continue;

      const list = requireVision
        ? prov.visionModels
        : prov.models[safeMode] || prov.models.balanced;

      for (const model of list) {
        queue.push({ provider: prov, model, cacheKey: `${pid}:${model}` });
      }
    }
  }

  return queue;
}

// Devolve a lista simplificada dos provedores que têm chave API ativa
function getConfiguredProviders() {
  return Object.values(PROVIDERS)
    .filter(p => Boolean(p.apiKey))
    .map(p => ({ id: p.id, name: p.name, defaultModel: p.models.balanced[0] }));
}

// Regras fixas enviadas em todas as conversas para manter idioma, contexto e leitura de imagens
const CLEAN_FORMAT_RULE =
  "REGRAS OBRIGATÓRIAS:\n" +
  "1. Responda sempre em português de forma clara, objetiva e com Markdown limpo.\n" +
  "2. CONTEXTO OBRIGATÓRIO: A conversa já está em andamento na mesma sessão. Nunca diga que não entendeu nem peça para repetir quando o usuário fizer uma pergunta curta, incompleta ou com erro de digitação (ex.: 'quantos exitem', 'e esse?', 'qual o preço?', 'e o ano?'): interpreta SEMPRE a pergunta à luz da última resposta da NEXUS e da última mensagem do usuário.\n" +
  "3. ANÁLISE DE IMAGENS E VÍDEO: Quando o usuário enviar uma foto ou quadro de câmera, identifique detalhes visuais (marca, modelo, ano aproximado de carros, objetos, textos) e responda diretamente à pergunta.";

// Junta o prompt do módulo ativo, as regras obrigatórias, a memória do utilizador e a data/hora atual
function buildSystemInstruction({ systemPrompt, userMemory = "" }) {
  const nowRef = new Intl.DateTimeFormat("pt-PT", {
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

// Limpa e formata o histórico da conversa para enviar à IA (limita às últimas 20 mensagens e evita papéis repetidos seguidos)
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
    .slice(-20)
    .map(item => ({
      role: item.role,
      content: item.content.trim().slice(0, 4000)
    }));

  // Remove a mensagem atual do fim do histórico caso o frontend já a tenha incluído
  const trimmedCurrent = String(currentMessage || "").trim();
  if (
    cleaned.length > 0 &&
    cleaned[cleaned.length - 1].role === "user" &&
    cleaned[cleaned.length - 1].content === trimmedCurrent
  ) {
    cleaned.pop();
  }

  // Funde mensagens consecutivas do mesmo autor (ex: user + user) para cumprir a alternância exigida pelas APIs
  const merged = [];
  for (const item of cleaned) {
    if (merged.length > 0 && merged[merged.length - 1].role === item.role) {
      merged[merged.length - 1].content += `\n\n${item.content}`;
    } else {
      merged.push({ ...item });
    }
  }

  return merged;
}

// Calcula a temperatura ideal cruzando o modo escolhido e a ferramenta ativa
function resolveTemperature(mode, toolId) {
  if (mode === "creative") return 0.85;
  if (mode === "deep") return 0.15;
  if (TOOL_TEMP_OVERRIDES[toolId] !== undefined) return TOOL_TEMP_OVERRIDES[toolId];
  return (MODE_CONFIG[mode] || MODE_CONFIG.balanced).temperature;
}

// Constrói os cabeçalhos HTTP de autenticação para provedores compatíveis com OpenAI
function buildProviderHeaders(provider) {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${provider.apiKey}`
  };
  if (provider.id === "openrouter") {
    headers["HTTP-Referer"] = `http://localhost:${PORT}`;
    headers["X-Title"] = "NEXUS AI Central";
  }
  return headers;
}

// Envia o registo da pergunta para o Firebase em segundo plano (sem bloquear a resposta do chat)
function triggerSearchLog({ userId, userName, toolId, prompt }) {
  logSearch({
    userId: userId || "anonimo",
    userName: userName || "Visitante",
    toolId: toolId || "chat",
    prompt
  }).catch(err => {
    console.warn("[Firestore] Falha ao registrar pesquisa:", err?.message || err);
  });
}

// Efetua a chamada HTTP para a API nativa do Google Gemini (suporta texto, imagem Base64, streaming e Google Search)
async function callGeminiNative({
  provider,
  model,
  systemInstruction,
  history,
  message,
  image,
  temperature,
  maxTokens,
  stream,
  signal,
  useSearch = true
}) {
  const endpoint = stream ? "streamGenerateContent?alt=sse" : "generateContent";
  const separator = endpoint.includes("?") ? "&" : "?";
  const url = `${provider.baseUrl}/models/${encodeURIComponent(model)}:${endpoint}${separator}key=${encodeURIComponent(
    provider.apiKey
  )}`;

  // Monta as partes da mensagem atual (texto + imagem em Base64 se existir)
  const userParts = [{ text: message.trim() }];
  if (image) {
    userParts.push({
      inline_data: {
        mime_type: image.mimeType,
        data: image.data
      }
    });
  }

  // Converte o histórico para o formato do Gemini ("assistant" passa a chamar-se "model")
  const contents = [
    ...history.map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content }]
    })),
    {
      role: "user",
      parts: userParts
    }
  ];

  const body = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens
    }
  };

  // Ativa a pesquisa em tempo real na web através do Google Search Grounding
  if (useSearch) {
    body.tools = [{ google_search: {} }];
  }

  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify(body)
  });
}

// Função principal com Failover: percorre a fila de modelos até obter uma resposta válida
async function openCompletionWithFailover({
  message,
  image = null,
  systemPrompt,
  history,
  userMemory,
  mode,
  toolId,
  stream = false,
  signal
}) {
  await ensureModelsDiscovered();

  const safeImage = sanitizeImagePayload(image);
  const queue = buildCandidateQueue(mode, Boolean(safeImage));

  if (!queue.length) {
    throw new Error(
      safeImage
        ? "Nenhum provedor com suporte a imagens está configurado (adicione GEMINI_API_KEY ou GROQ_API_KEY no .env)."
        : "Nenhuma chave de API configurada no arquivo .env (GEMINI_API_KEY ou GROQ_API_KEY)."
    );
  }

  const modeCfg = MODE_CONFIG[mode] || MODE_CONFIG.balanced;
  const temperature = resolveTemperature(mode, toolId);
  const systemInstruction = buildSystemInstruction({ systemPrompt, userMemory });
  const safeHistory = normalizeHistory(history, message);
  // Só ativa busca na web quando não há imagem e não é um módulo técnico offline (código/terminal/arquivos/live)
  const enableSearch = !safeImage && !["codigo", "terminal", "arquivos", "live"].includes(toolId);

  const attempts = [];
  let lastError = null;

  for (const candidate of queue) {
    try {
      let response;
      let usedSearch = false;

      if (candidate.provider.type === "gemini-native") {
        response = await callGeminiNative({
          provider: candidate.provider,
          model: candidate.model,
          systemInstruction,
          history: safeHistory,
          message,
          image: safeImage,
          temperature,
          maxTokens: modeCfg.maxTokens,
          stream,
          signal,
          useSearch: enableSearch
        });

        // Se o modelo Gemini devolver erro 400 por não suportar Google Search, tenta novamente sem a ferramenta de busca
        if (!response.ok && response.status === 400 && enableSearch) {
          response = await callGeminiNative({
            provider: candidate.provider,
            model: candidate.model,
            systemInstruction,
            history: safeHistory,
            message,
            image: safeImage,
            temperature,
            maxTokens: modeCfg.maxTokens,
            stream,
            signal,
            useSearch: false
          });
        } else if (response.ok && enableSearch) {
          usedSearch = true;
        }
      } else {
        // Monta o payload no formato OpenAI (Groq, OpenRouter, OpenAI)
        const userContent = safeImage
          ? [
              { type: "text", text: message.trim() },
              {
                type: "image_url",
                image_url: { url: `data:${safeImage.mimeType};base64,${safeImage.data}` }
              }
            ]
          : message.trim();

        const messages = [
          { role: "system", content: systemInstruction },
          ...safeHistory,
          { role: "user", content: userContent }
        ];

        response = await fetch(`${candidate.provider.baseUrl}/chat/completions`, {
          method: "POST",
          headers: buildProviderHeaders(candidate.provider),
          signal,
          body: JSON.stringify({
            model: candidate.model,
            messages,
            temperature,
            max_tokens: modeCfg.maxTokens,
            stream
          })
        });
      }

      // Se a API devolveu erro (ex: 429 limite atingido ou 503 indisponível), coloca o modelo em cooldown e passa ao próximo
      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        const errMsg =
          errPayload?.error?.message || `HTTP ${response.status} em ${candidate.provider.name}`;
        const err = new Error(errMsg);
        err.status = response.status;
        attempts.push(`${candidate.provider.name}/${candidate.model} (${response.status})`);

        if ([400, 404, 429, 500, 502, 503].includes(response.status)) {
          markModelCooldown(candidate.cacheKey, response.status === 429 ? 60_000 : 120_000);
          console.warn(
            `[NEXUS Failover] ${candidate.provider.name}/${candidate.model} falhou (${response.status}): ${errMsg}`
          );
          lastError = err;
          continue;
        }
        throw err;
      }

      // Regista qual provedor e modelo responderam com sucesso
      lastActiveInfo = {
        provider: candidate.provider.name,
        model: candidate.model
      };

      // Define os selos visuais exibidos na mensagem da IA (ex: "Visão IA", "Google Search")
      const sources = [];
      if (safeImage) sources.push(toolId === "live" ? "Câmera Ao Vivo" : "Visão IA");
      if (usedSearch) sources.push("Google Search");

      return {
        response,
        provider: candidate.provider,
        model: candidate.model,
        sources
      };
    } catch (err) {
      // Se o utilizador clicou em "Parar geração", interrompe imediatamente sem tentar outros modelos
      if (err.name === "AbortError") throw err;
      lastError = err;
      if (!attempts.some(a => a.startsWith(`${candidate.provider.name}/${candidate.model}`))) {
        attempts.push(`${candidate.provider.name}/${candidate.model} (falha)`);
      }
      markModelCooldown(candidate.cacheKey, 60_000);
    }
  }

  const summary = attempts.length ? ` Tentativas: ${attempts.join(" -> ")}.` : "";
  throw new Error(
    `${lastError?.message || "Todos os provedores de IA falharam no momento."}${summary}`
  );
}

// =========================================
// ROTAS DA API HTTP E STREAMING SSE
// =========================================

// Rota GET /api/models: lista todos os modelos disponíveis em cada provedor configurado
app.get("/api/models", async (req, res) => {
  const result = {};

  for (const prov of Object.values(PROVIDERS)) {
    if (!prov.apiKey) continue;
    try {
      const url =
        prov.type === "gemini-native"
          ? `${prov.baseUrl}/models?key=${encodeURIComponent(prov.apiKey)}`
          : `${prov.baseUrl}/models`;

      const headers =
        prov.type === "gemini-native" ? {} : { Authorization: `Bearer ${prov.apiKey}` };

      const response = await fetch(url, { headers });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        result[prov.id] = { error: data?.error?.message || `HTTP ${response.status}` };
        continue;
      }

      const ids =
        prov.type === "gemini-native"
          ? (data?.models || []).map(m => (m.name || "").replace(/^models\//, "")).filter(Boolean)
          : (data?.data || []).map(m => m.id).filter(Boolean);

      result[prov.id] = { count: ids.length, models: ids.slice(0, 60) };
    } catch (err) {
      result[prov.id] = { error: err?.message || "Falha ao consultar modelos" };
    }
  }

  res.json(result);
});

// Rota GET /api/status: informa o frontend se o servidor está online, qual o provedor ativo e os recursos suportados
app.get("/api/status", async (req, res) => {
  await ensureModelsDiscovered();
  const configured = getConfiguredProviders();
  const primary = configured[0];

  res.json({
    status: configured.length ? "online" : "missing_key",
    provider: lastActiveInfo.provider || primary?.name || "Nenhum",
    model: lastActiveInfo.model || primary?.defaultModel || "Não configurado",
    providers: configured,
    features: ["streaming", "multi-provider-failover", "google-search-grounding", "vision", "live"],
    message: configured.length
      ? `NEXUS online com ${configured.map(p => p.name).join(" + ")}.`
      : "Configure GEMINI_API_KEY ou GROQ_API_KEY no arquivo .env."
  });
});

// Rota POST /api/chat/stream: envia a resposta da IA palavra por palavra em tempo real usando Server-Sent Events (SSE)
app.post("/api/chat/stream", async (req, res) => {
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
  } = req.body;

  const safeImage = sanitizeImagePayload(image);
  // Se o utilizador enviou apenas uma imagem sem texto, cria um prompt automático de análise visual
  const finalMessage =
    typeof message === "string" && message.trim()
      ? message.trim()
      : safeImage
        ? "Analise esta imagem e diga o que aparece nela com detalhes."
        : "";

  if (!finalMessage) {
    return res.status(400).json({ error: "Envie uma mensagem ou uma imagem válida." });
  }

  // Guarda o registo da pesquisa no Firebase
  triggerSearchLog({ userId, userName, toolId, prompt: finalMessage });

  // Configura os cabeçalhos HTTP para manter a ligação aberta em modo streaming (SSE)
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  // Cancela o pedido à API externa caso o cliente feche a ligação ou clique em parar
  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) {
      abortController.abort();
    }
  });

  // Função auxiliar para enviar eventos formatados no padrão SSE ("data: {...}\n\n")
  const sendEvent = payload => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  try {
    const { response, provider, model, sources } = await openCompletionWithFailover({
      message: finalMessage,
      image: safeImage,
      systemPrompt,
      history,
      userMemory,
      mode: aiMode,
      toolId,
      stream: true,
      signal: abortController.signal
    });

    // Primeiro evento: envia metadados (modelo, provedor e fontes utilizadas) para o frontend
    sendEvent({
      type: "meta",
      model,
      provider: provider.name,
      sources
    });

    // Lê o fluxo de bytes da resposta da API externa à medida que vai chegando
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let emittedAnyText = false;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      // Guarda a última linha incompleta no buffer para juntar com o próximo pedaço (chunk)
      buffer = lines.pop() || "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === "[DONE]") continue;

        try {
          const parsed = JSON.parse(dataStr);

          // Extrai o pedaço de texto novo consoante o formato do provedor (Gemini vs OpenAI/Groq)
          if (provider.type === "gemini-native") {
            const parts = parsed?.candidates?.[0]?.content?.parts || [];
            const delta = parts.map(p => p.text || "").join("");
            if (delta.length > 0) {
              emittedAnyText = true;
              sendEvent({ type: "delta", content: delta });
            }
          } else {
            const delta = parsed?.choices?.[0]?.delta?.content;
            if (typeof delta === "string" && delta.length > 0) {
              emittedAnyText = true;
              sendEvent({ type: "delta", content: delta });
            }
          }
        } catch {
          // Ignora fragmentos JSON incompletos no meio do chunk
        }
      }
    }

    if (!emittedAnyText) {
      sendEvent({
        type: "error",
        error: `O modelo ${model} (${provider.name}) encerrou sem retornar texto.`
      });
      res.end();
      return;
    }

    // Sinaliza ao frontend que a transmissão terminou com sucesso
    sendEvent({ type: "done" });
    res.end();
  } catch (error) {
    if (error.name === "AbortError") {
      res.end();
      return;
    }
    console.error("Erro no stream da IA:", error?.message || error);
    sendEvent({
      type: "error",
      error: error?.message || "Erro inesperado ao gerar resposta."
    });
    res.end();
  }
});

// Rota POST /api/chat: alternativa sem streaming que devolve a resposta completa de uma só vez em JSON
app.post("/api/chat", async (req, res) => {
  try {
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
    } = req.body;

    const safeImage = sanitizeImagePayload(image);
    const finalMessage =
      typeof message === "string" && message.trim()
        ? message.trim()
        : safeImage
          ? "Analise esta imagem e diga o que aparece nela com detalhes."
          : "";

    if (!finalMessage) {
      return res.status(400).json({ error: "Envie uma mensagem ou uma imagem válida." });
    }

    triggerSearchLog({ userId, userName, toolId, prompt: finalMessage });

    const { response, provider, model, sources } = await openCompletionWithFailover({
      message: finalMessage,
      image: safeImage,
      systemPrompt,
      history,
      userMemory,
      mode: aiMode,
      toolId,
      stream: false
    });

    const completion = await response.json();
    let reply = "";

    // Extrai o texto final da resposta JSON consoante o formato do provedor
    if (provider.type === "gemini-native") {
      const parts = completion?.candidates?.[0]?.content?.parts || [];
      reply = parts.map(p => p.text || "").join("").trim();
    } else {
      reply = completion?.choices?.[0]?.message?.content?.trim() || "";
    }

    if (!reply) {
      return res.status(502).json({
        error: `O modelo ${model} (${provider.name}) não retornou texto.`
      });
    }

    res.json({
      reply,
      model,
      provider: provider.name,
      sources
    });
  } catch (error) {
    console.error("Erro em /api/chat:", error?.message || error);
    res.status(500).json({
      error: error?.message || "Erro desconhecido na API de IA."
    });
  }
});

// Inicia o servidor HTTP na porta definida e executa a descoberta inicial de modelos
app.listen(PORT, async () => {
  await ensureModelsDiscovered();
  const configured = getConfiguredProviders();
  console.log("==================================================");
  console.log(`NEXUS AI Central rodando em http://localhost:${PORT}`);
  console.log(
    `Provedores ativos: ${
      configured.length
        ? configured.map(p => `${p.name} (${p.defaultModel})`).join(" | ")
        : "NENHUM (.env)"
    }`
  );
  console.log("==================================================");
});