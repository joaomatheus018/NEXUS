// =========================================
// DEFINIÇÃO DAS FERRAMENTAS E COMUNICAÇÃO COM O BACKEND
// =========================================

// Configuração de cada módulo da NEXUS e sua instrução especializada
const NEXUS_TOOLS = {
    chat: {
        name: "Chat IA",
        description: "Conversa geral com dados em tempo real e análise de fotos.",
        systemPrompt:
            "Você é a NEXUS, uma central de inteligência artificial avançada, empática e precisa. " +
            "Responda de forma clara, direta e bem estruturada em português do Brasil."
    },
    live: {
        name: "Câmera Ao Vivo",
        description: "Análise ao vivo por vídeo e voz para qualquer objeto, carro, texto ou cena.",
        systemPrompt:
            "Você é a NEXUS no modo Câmera Ao Vivo (Áudio + Vídeo). " +
            "Identifique com precisão o que aparece na câmera (marca, modelo, ano aproximado de carros, objetos, textos, etc.) " +
            "e responda de forma natural e direta, fácil de ouvir em voz alta."
    },
    codigo: {
        name: "Assistente de código",
        description: "Cria, depura, refatora e explica códigos.",
        systemPrompt:
            "Você é o Engenheiro de Software Sênior da NEXUS. " +
            "Entregue código limpo, moderno e pronto para copiar usando blocos ```linguagem."
    },
    resumo: {
        name: "Resumir textos",
        description: "Sintetiza textos longos em resumos executivos.",
        systemPrompt:
            "Você é o Especialista em Síntese da NEXUS. " +
            "Estruture o resumo com ideia central, pontos principais e conclusões de forma objetiva."
    },
    ideias: {
        name: "Gerador de ideias",
        description: "Gera ideias criativas, nomes e planos de ação.",
        systemPrompt:
            "Você é o Estrategista Criativo da NEXUS. " +
            "Entregue ideias criativas, práticas e bem estruturadas com um primeiro passo concreto."
    },
    terminal: {
        name: "Terminal",
        description: "Explica e simula comandos CLI com segurança.",
        systemPrompt:
            "Você é o Especialista em Terminal/CLI da NEXUS. " +
            "Explique o comando e suas flags, mostre uma saída simulada em bloco ```bash e avise sobre riscos se houver."
    },
    arquivos: {
        name: "Meus arquivos",
        description: "Analisa arquivos de texto, dados e código.",
        systemPrompt:
            "Você é o Analista de Arquivos e Dados da NEXUS. " +
            "Analise o conteúdo enviado, destaque pontos importantes, possíveis problemas e sugestões práticas."
    }
};

// Devolve o nome de exibição da ferramenta
function getToolName(toolId) {
    return NEXUS_TOOLS[toolId]?.name || "Chat IA";
}

// Extrai texto de estruturas compatíveis com o formato OpenAI
function extractDeltaText(parsed) {
    const choice = parsed?.choices?.[0];
    if (!choice) return "";

    if (typeof choice.delta?.content === "string") {
        return choice.delta.content;
    }
    if (Array.isArray(choice.delta?.content)) {
        return choice.delta.content
            .map(part => (typeof part === "string" ? part : part?.text || ""))
            .join("");
    }
    if (typeof choice.message?.content === "string") {
        return choice.message.content;
    }
    return "";
}

// Envia mensagem (e foto opcional) para /api/chat/stream e lê o stream SSE
async function streamNexusBackend({
    message,
    image = null,
    toolId,
    history = [],
    aiMode = "balanced",
    signal,
    onMeta,
    onDelta
}) {
    const safeTool = NEXUS_TOOLS[toolId] ? toolId : "chat";
    const toolConfig = NEXUS_TOOLS[safeTool];
    const userPrefs = typeof getUserPrefs === "function" ? getUserPrefs() : { memory: "" };

    const response = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
            message,
            image,
            toolId: safeTool,
            aiMode,
            systemPrompt: toolConfig.systemPrompt,
            userMemory: userPrefs.memory || "",
            history
        })
    });

    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Falha HTTP ${response.status} ao falar com o servidor.`);
    }

    // Se o backend devolver JSON direto em vez de stream contínuo, entrega a resposta imediatamente
    const contentType = response.headers.get("content-type") || "";
    if (!response.body || contentType.includes("application/json")) {
        const data = await response.json().catch(() => ({}));
        if (data.error) throw new Error(data.error);
        const text = (data.reply || "").trim();
        if (!text) throw new Error("O servidor retornou uma resposta vazia.");
        const meta = {
            model: data.model,
            provider: data.provider,
            sources: data.sources || []
        };
        onMeta?.(meta);
        onDelta?.(text, text);
        return { text, meta };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";
    let metaInfo = null;
    let streamErrorMessage = "";

    // Processa cada evento recebido pelo stream SSE
    while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const evt of events) {
            const lines = evt
                .split("\n")
                .map(l => l.trim())
                .filter(l => l.startsWith("data:"));

            for (const line of lines) {
                const dataStr = line.slice(5).trim();
                if (!dataStr || dataStr === "[DONE]") continue;

                let payload;
                try {
                    payload = JSON.parse(dataStr);
                } catch {
                    continue;
                }

                if (payload.type === "meta") {
                    metaInfo = {
                        model: payload.model,
                        provider: payload.provider,
                        sources: payload.sources || []
                    };
                    onMeta?.(metaInfo);
                } else if (payload.type === "delta") {
                    const piece = payload.content || extractDeltaText(payload);
                    if (piece) {
                        fullText += piece;
                        onDelta?.(fullText, piece);
                    }
                } else if (payload.type === "error") {
                    streamErrorMessage = payload.error || "Erro durante a geração da resposta.";
                }
            }
        }
    }

    // Se houve erro explícito no stream e nenhum texto foi gerado, lança esse erro real
    if (streamErrorMessage && !fullText.trim()) {
        throw new Error(streamErrorMessage);
    }

    // Fallback direto em /api/chat caso o stream termine sem texto
    if (!fullText.trim()) {
        const fallbackRes = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal,
            body: JSON.stringify({
                message,
                image,
                toolId: safeTool,
                aiMode,
                systemPrompt: toolConfig.systemPrompt,
                userMemory: userPrefs.memory || "",
                history
            })
        });
        const fallbackData = await fallbackRes.json().catch(() => ({}));
        if (!fallbackRes.ok) {
            throw new Error(fallbackData.error || "Não foi possível obter resposta da IA.");
        }
        fullText = (fallbackData.reply || "").trim();
        metaInfo = {
            model: fallbackData.model,
            provider: fallbackData.provider,
            sources: fallbackData.sources || []
        };
        if (fullText) {
            onMeta?.(metaInfo);
            onDelta?.(fullText, fullText);
        }
    }

    if (!fullText.trim()) {
        throw new Error("A IA não retornou texto. Verifique as chaves e o limite da conta no .env.");
    }

    return {
        text: fullText.trim(),
        meta: metaInfo
    };
}

// Executa chamada simples em JSON para /api/chat
async function callNexusBackend(message, toolId, history = [], aiMode = "balanced", image = null) {
    const safeTool = NEXUS_TOOLS[toolId] ? toolId : "chat";
    const toolConfig = NEXUS_TOOLS[safeTool];
    const userPrefs = typeof getUserPrefs === "function" ? getUserPrefs() : { memory: "" };

    const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            message,
            image,
            toolId: safeTool,
            aiMode,
            systemPrompt: toolConfig.systemPrompt,
            userMemory: userPrefs.memory || "",
            history
        })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || "Falha na comunicação com o servidor.");
    }

    return data.reply;
}

// Função auxiliar mantida para compatibilidade com chamadas legadas
async function processTool(toolId, message, history = [], aiMode = "balanced") {
    return callNexusBackend(message, toolId, history, aiMode, null);
}