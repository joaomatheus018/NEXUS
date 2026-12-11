// =========================================
// // CAMADA DE CHAMADA DA IA COM SUPORTE A IMAGEM
// =========================================

// // Envia mensagem e/ou imagem em streaming para o backend da NEXUS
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
    // // Permite enviar apenas uma foto sem precisar digitar texto
    if (!message.trim() && !image) {
        return { text: "Digite uma mensagem ou envie uma foto para continuar.", isError: false, meta: null };
    }

    try {
        // // Repassa a imagem (mimeType + data) junto com o texto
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

// // Mantém compatibilidade com chamadas sem streaming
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