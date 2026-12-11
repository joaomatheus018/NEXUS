// =========================================
// CAMADA DE CHAMADA DA IA (LOCAL EXPRESS + NETLIFY FUNCTIONS)
// =========================================

// Verifica se o site está rodando localmente (localhost) ou hospedado na nuvem (Netlify)
function isLocalhostEnv() {
    const host = window.location?.hostname || "";
    return host === "localhost" || host === "127.0.0.1" || host === "";
}

// Obtém as preferências salvas do usuário com proteção caso history.js ainda não tenha carregado
function getUserPrefsSafe() {
    try {
        if (typeof getUserPrefs === "function") {
            return getUserPrefs() || {};
        }
    } catch {}
    return {};
}

// Retorna o texto da memória permanente configurada pelo usuário
function getUserMemorySafe() {
    return getUserPrefsSafe().memory || "";
}

// Obtém o prompt de sistema específico do módulo ativo (chat, código, resumo, etc.)
function getSystemPromptSafe(toolId) {
    try {
        if (typeof getToolSystemPrompt === "function") {
            return getToolSystemPrompt(toolId);
        }
    } catch {}
    return "Você é a NEXUS, uma central de inteligência artificial avançada em português.";
}

// Recupera o histórico de mensagens a partir de variáveis globais ou do próprio DOM como plano B
function buildFallbackHistoryFromState(currentMessage = "") {
    const candidates = [];

    // Verifica possíveis arrays globais onde mensagens possam estar armazenadas
    const stateArrays = [
        window.chatHistory,
        window.messages,
        window.conversationHistory,
        window.currentMessages,
        window.state?.messages
    ];

    for (const arr of stateArrays) {
        if (Array.isArray(arr) && arr.length > 0) {
            for (const m of arr) {
                const rawRole = m?.role || m?.sender || m?.from || (m?.isUser ? "user" : "");
                const role =
                    rawRole === "assistant" || rawRole === "bot" || rawRole === "nexus" || rawRole === "model"
                        ? "assistant"
                        : rawRole === "user" || rawRole === "usuario"
                            ? "user"
                            : "";
                const content = String(m?.content ?? m?.text ?? m?.message ?? "").trim();
                if (role && content && !m?.isError) {
                    candidates.push({ role, content });
                }
            }
            if (candidates.length > 0) break;
        }
    }

    // Se nenhum array global tiver mensagens, lê as bolhas já renderizadas na tela HTML
    if (candidates.length === 0 && typeof document !== "undefined") {
        const msgEls = document.querySelectorAll("[data-role], .message, .chat-message");
        msgEls.forEach(el => {
            const attrRole = (el.getAttribute("data-role") || "").toLowerCase();
            const isAssistant =
                attrRole.includes("assistant") ||
                attrRole.includes("bot") ||
                attrRole.includes("nexus") ||
                el.classList.contains("assistant") ||
                el.classList.contains("bot");
            const isUser =
                attrRole.includes("user") ||
                el.classList.contains("user");
            const textEl = el.querySelector(".message-content, .content, .text, p") || el;
            const content = String(textEl?.innerText || textEl?.textContent || "").trim();
            if ((isAssistant || isUser) && content) {
                candidates.push({
                    role: isAssistant ? "assistant" : "user",
                    content
                });
            }
        });
    }

    // Evita duplicar a mensagem atual caso ela já seja a última do histórico
    const trimmedMsg = String(currentMessage || "").trim();
    if (
        candidates.length > 0 &&
        candidates[candidates.length - 1].role === "user" &&
        candidates[candidates.length - 1].content === trimmedMsg
    ) {
        candidates.pop();
    }

    return candidates.slice(-16);
}

// Normaliza e limpa o histórico de conversa antes de enviá-lo para a API
function resolveHistoryToSend(history, currentMessage) {
    if (Array.isArray(history) && history.length > 0) {
        const normalized = history
            .map(m => {
                const rawRole = m?.role || m?.sender || "";
                const role =
                    rawRole === "assistant" || rawRole === "bot" || rawRole === "nexus" || rawRole === "model"
                        ? "assistant"
                        : rawRole === "user"
                            ? "user"
                            : "";
                const content = String(m?.content ?? m?.text ?? "").trim();
                return role && content && !m?.isError ? { role, content } : null;
            })
            .filter(Boolean);

        if (normalized.length > 0) {
            const trimmedMsg = String(currentMessage || "").trim();
            if (
                normalized[normalized.length - 1].role === "user" &&
                normalized[normalized.length - 1].content === trimmedMsg
            ) {
                normalized.pop();
            }
            if (normalized.length > 0) return normalized.slice(-16);
        }
    }

    return buildFallbackHistoryFromState(currentMessage);
}

// Envia uma requisição simples (JSON completo, sem streaming) para o Express local ou Netlify Function
async function callNexusBackend(message, toolId = "chat", history = [], aiMode = "balanced", image = null) {
    const endpoint = isLocalhostEnv() ? "/api/chat" : "/.netlify/functions/chat";
    const prefs = getUserPrefsSafe();
    const cleanMessage = String(message || "").trim();
    const payload = {
        message: cleanMessage,
        image: image || null,
        systemPrompt: getSystemPromptSafe(toolId),
        history: resolveHistoryToSend(history, cleanMessage),
        toolId,
        aiMode,
        userMemory: getUserMemorySafe(),
        userId: prefs.id || prefs.userId || "anonimo",
        userName: prefs.name || "Visitante"
    };

    const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data?.error || `Erro HTTP ${response.status} ao consultar a IA.`);
    }

    return data?.reply || data?.text || "";
}

// Envia a pergunta e recebe a resposta em tempo real (SSE no localhost ou JSON na função do Netlify)
async function streamNexusBackend({
    message = "",
    image = null,
    toolId = "chat",
    history = [],
    aiMode = "balanced",
    signal,
    onMeta,
    onDelta
}) {
    const prefs = getUserPrefsSafe();
    const cleanMessage = String(message || "").trim();
    const payload = {
        message: cleanMessage,
        image: image || null,
        systemPrompt: getSystemPromptSafe(toolId),
        history: resolveHistoryToSend(history, cleanMessage),
        toolId,
        aiMode,
        userMemory: getUserMemorySafe(),
        userId: prefs.id || prefs.userId || "anonimo",
        userName: prefs.name || "Visitante"
    };

    // No Netlify, chama a função serverless /.netlify/functions/chat e entrega o resultado de uma vez
    if (!isLocalhostEnv()) {
        const response = await fetch("/.netlify/functions/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal,
            body: JSON.stringify(payload)
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data?.error || `Erro HTTP ${response.status} na função do Netlify.`);
        }

        const meta = {
            model: data?.model || "",
            provider: data?.provider || "",
            sources: Array.isArray(data?.sources) ? data.sources : []
        };
        if (typeof onMeta === "function") onMeta(meta);

        const fullText = data?.reply || data?.text || "";
        if (typeof onDelta === "function") onDelta(fullText);

        return { text: fullText, meta };
    }

    // No servidor local Express, conecta à rota de streaming /api/chat/stream
    const response = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData?.error || `Erro HTTP ${response.status} no stream.`);
    }

    if (!response.body) {
        const fallbackText = await callNexusBackend(message, toolId, history, aiMode, image);
        if (typeof onDelta === "function") onDelta(fallbackText);
        return { text: fallbackText, meta: null };
    }

    // Lê os eventos SSE (meta, delta e error) conforme chegam do servidor
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let accumulated = "";
    let meta = null;

    while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr || jsonStr === "[DONE]") continue;

            try {
                const evt = JSON.parse(jsonStr);
                if (evt.type === "meta") {
                    meta = {
                        model: evt.model || "",
                        provider: evt.provider || "",
                        sources: Array.isArray(evt.sources) ? evt.sources : []
                    };
                    if (typeof onMeta === "function") onMeta(meta);
                } else if (evt.type === "delta" && typeof evt.content === "string") {
                    accumulated += evt.content;
                    if (typeof onDelta === "function") onDelta(accumulated);
                } else if (evt.type === "error") {
                    throw new Error(evt.error || "Erro durante o streaming da IA.");
                }
            } catch (parseErr) {
                if (parseErr.message && !parseErr.message.includes("JSON")) {
                    throw parseErr;
                }
            }
        }
    }

    return { text: accumulated, meta };
}

// Interface principal chamada por chat.js para gerar respostas com tratamento de cancelamento (AbortError)
async function streamAIMessage({
    message = "",
    image = null,
    toolId = "chat",
    history = [],
    aiMode = "balanced",
    signal,
    onMeta,
    onDelta
}) {
    if (!message.trim() && !image) {
        return { text: "Digite uma mensagem ou envie uma foto para continuar.", isError: false, meta: null };
    }

    try {
        const result = await streamNexusBackend({
            message: message.trim(),
            image,
            toolId,
            history,
            aiMode,
            signal,
            onMeta,
            onDelta
        });
        return { text: result.text, isError: false, meta: result.meta };
    } catch (error) {
        if (error.name === "AbortError") {
            return { aborted: true, isError: false };
        }
        console.error("Erro no processamento da IA:", error);
        return {
            text: error.message || "Ocorreu um erro ao processar sua solicitação.",
            isError: true,
            meta: null
        };
    }
}

// Alternativa sem streaming para chamadas diretas de turno único
async function processAIMessage(message, toolId = "chat", history = [], aiMode = "balanced", image = null) {
    if (!message.trim() && !image) {
        return { text: "Digite uma mensagem ou envie uma foto para continuar.", isError: false };
    }

    try {
        const reply = await callNexusBackend(message.trim(), toolId, history, aiMode, image);
        return { text: reply, isError: false };
    } catch (error) {
        console.error("Erro no processamento da IA:", error);
        return {
            text: error.message || "Ocorreu um erro ao processar sua solicitação.",
            isError: true
        };
    }
}