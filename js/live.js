// =========================================
// MÓDULO CÂMERA AO VIVO (ÁUDIO + VÍDEO JUNTOS)
// =========================================

// Referências dos elementos HTML da tela Câmera Ao Vivo
const liveVideo = document.getElementById("liveVideo");
const livePlaceholder = document.getElementById("livePlaceholder");
const liveStatusBadge = document.getElementById("liveStatusBadge");
const liveToggleCamBtn = document.getElementById("liveToggleCamBtn");
const liveSwitchCamBtn = document.getElementById("liveSwitchCamBtn");
const liveAskVoiceBtn = document.getElementById("liveAskVoiceBtn");
const liveContinuousBtn = document.getElementById("liveContinuousBtn");
const liveStopSpeechBtn = document.getElementById("liveStopSpeechBtn");
const liveTextInput = document.getElementById("liveTextInput");
const liveSendTextBtn = document.getElementById("liveSendTextBtn");
const liveFeed = document.getElementById("liveFeed");

// Estado interno da câmera ao vivo
let liveStream = null; // Fluxo de vídeo ativo
let liveFacingMode = "environment"; // Começa na câmera traseira (ideal para filmar carros/objetos)
let liveRecognition = null; // Reconhecimento de voz
let liveIsListening = false; // Indica se o microfone está ouvindo
let liveIsBusy = false; // Evita enviar duas perguntas ao mesmo tempo
let liveContinuousMode = false; // Se ligado, volta a ouvir automaticamente após a IA falar
let liveHistory = []; // Memória curta da conversa ao vivo

// Atualiza o selo visual de status no topo da Câmera Ao Vivo
function setLiveStatus(text, isOnline = false) {
    if (!liveStatusBadge) return;
    liveStatusBadge.textContent = text;
    liveStatusBadge.classList.toggle("live-on", isOnline);
}

// Liga a câmera ao vivo usando a câmera traseira ou frontal
async function startLiveCamera() {
    stopLiveCamera(); // Garante que não há câmera anterior aberta

    try {
        liveStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: liveFacingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false
        });

        if (liveVideo) liveVideo.srcObject = liveStream;
        livePlaceholder?.classList.add("hidden");
        setLiveStatus("● AO VIVO — PRONTO PARA PERGUNTAR", true);

        if (liveToggleCamBtn) {
            liveToggleCamBtn.innerHTML = '<i data-lucide="video-off"></i> Desligar câmera';
        }
        if (liveAskVoiceBtn) liveAskVoiceBtn.disabled = false;
        if (liveContinuousBtn) liveContinuousBtn.disabled = false;
        if (window.lucide) lucide.createIcons();
    } catch (err) {
        console.error("Erro ao abrir câmera ao vivo:", err);
        showToast("Não foi possível acessar a câmera. Verifique as permissões e o uso de HTTPS.", "error");
        setLiveStatus("● ERRO AO ABRIR CÂMERA", false);
    }
}

// Desliga a câmera, o microfone e a voz da IA
function stopLiveCamera() {
    if (liveStream) {
        liveStream.getTracks().forEach(track => track.stop());
        liveStream = null;
    }
    if (liveVideo) liveVideo.srcObject = null;
    livePlaceholder?.classList.remove("hidden");

    if (liveRecognition && liveIsListening) {
        liveRecognition.stop();
    }
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }

    liveIsListening = false;
    liveContinuousMode = false;
    setLiveStatus("● CÂMERA DESLIGADA", false);

    if (liveToggleCamBtn) {
        liveToggleCamBtn.innerHTML = '<i data-lucide="video"></i> Ligar câmera';
    }
    if (liveAskVoiceBtn) {
        liveAskVoiceBtn.disabled = true;
        liveAskVoiceBtn.innerHTML = '<i data-lucide="mic"></i> Perguntar por Voz';
    }
    if (liveContinuousBtn) {
        liveContinuousBtn.disabled = true;
        liveContinuousBtn.innerHTML = '<i data-lucide="repeat"></i> Contínuo: OFF';
    }
    if (window.lucide) lucide.createIcons();
}

// Captura o quadro (frame) atual do vídeo como imagem JPEG Base64
function captureCurrentLiveFrame() {
    if (!liveVideo || !liveVideo.videoWidth) return null;

    const maxDim = 1024; // Boa nitidez com envio bem rápido
    let width = liveVideo.videoWidth;
    let height = liveVideo.videoHeight;

    if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(liveVideo, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    return {
        mimeType: "image/jpeg",
        data: dataUrl.split(",")[1],
        dataUrl
    };
}

// Adiciona uma mensagem (sua ou da NEXUS) no painel da Câmera Ao Vivo
function appendLiveFeedItem(role, text, thumbUrl = null) {
    if (!liveFeed) return;
    liveFeed.querySelector(".live-feed-empty")?.remove();

    const item = document.createElement("div");
    item.className = `live-feed-item ${role}`;

    const label = document.createElement("strong");
    label.textContent = role === "user" ? "Você" : "NEXUS";
    item.appendChild(label);

    if (thumbUrl) {
        const img = document.createElement("img");
        img.src = thumbUrl;
        img.alt = "Frame capturado";
        img.className = "live-feed-thumb";
        item.appendChild(img);
    }

    const p = document.createElement("p");
    p.textContent = text;
    item.appendChild(p);

    liveFeed.appendChild(item);
    liveFeed.scrollTop = liveFeed.scrollHeight;
}

// Faz a NEXUS falar a resposta em voz alta em português do Brasil
function speakLiveReply(text) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();

    // Remove símbolos de Markdown para a voz soar natural
    const cleanText = text.replace(/[#*`>_]+/g, "").trim();
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = "pt-BR";
    utterance.rate = 1.05;

    // Se o Modo Contínuo estiver ligado, volta a ouvir quando a IA terminar de falar
    utterance.onend = () => {
        if (liveContinuousMode && liveStream && !liveIsBusy) {
            startLiveVoiceQuestion();
        }
    };

    window.speechSynthesis.speak(utterance);
}

// Envia o quadro atual da câmera + a pergunta (voz ou texto) via camada unificada ai/ai.js
async function askAboutLiveVideo(questionText) {
    if (liveIsBusy) return;
    if (!liveStream) {
        showToast("Ligue a câmera primeiro!", "error");
        return;
    }

    const frame = captureCurrentLiveFrame();
    if (!frame) {
        showToast("Aguarde a imagem da câmera estabilizar.", "error");
        return;
    }

    const prompt = (questionText || "").trim() || "O que você está vendo na câmera agora?";
    liveIsBusy = true;
    setLiveStatus("● ANALISANDO VÍDEO...", true);
    appendLiveFeedItem("user", prompt, frame.dataUrl);

    try {
        let reply = "";
        if (typeof callNexusBackend === "function") {
            reply = await callNexusBackend(
                prompt,
                "live",
                liveHistory.slice(-6),
                "fast",
                { mimeType: frame.mimeType, data: frame.data }
            );
        } else {
            const res = await fetch("/api/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    message: prompt,
                    image: { mimeType: frame.mimeType, data: frame.data },
                    toolId: "live",
                    aiMode: "fast",
                    systemPrompt: typeof NEXUS_TOOLS !== "undefined" ? NEXUS_TOOLS.live?.systemPrompt : "",
                    history: liveHistory.slice(-6)
                })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Erro ao analisar o vídeo.");
            reply = data.reply || "";
        }

        const cleanReply = (reply || "Não consegui identificar.").trim();
        appendLiveFeedItem("assistant", cleanReply);

        // Guarda na memória curta da sessão ao vivo
        liveHistory.push({ role: "user", content: prompt });
        liveHistory.push({ role: "assistant", content: cleanReply });

        setLiveStatus("● AO VIVO — FALANDO RESPOSTA", true);
        speakLiveReply(cleanReply);
    } catch (err) {
        appendLiveFeedItem("assistant", `Erro: ${err.message}`);
        showToast(err.message, "error");
    } finally {
        liveIsBusy = false;
        if (liveStream) setLiveStatus("● AO VIVO — PRONTO PARA PERGUNTAR", true);
    }
}

// Ativa o microfone para você perguntar falando enquanto aponta a câmera
function startLiveVoiceQuestion() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
        showToast("Seu navegador não suporta microfone por voz. Use o campo de texto abaixo.", "error");
        return;
    }
    if (!liveStream || liveIsListening || liveIsBusy) return;

    if ("speechSynthesis" in window) window.speechSynthesis.cancel();

    liveRecognition = new SpeechRec();
    liveRecognition.lang = "pt-BR";
    liveRecognition.interimResults = false;
    liveRecognition.continuous = false;

    liveRecognition.onstart = () => {
        liveIsListening = true;
        setLiveStatus("● OUVINDO SUA PERGUNTA...", true);
        if (liveAskVoiceBtn) {
            liveAskVoiceBtn.innerHTML = '<i data-lucide="mic-off"></i> Ouvindo...';
            if (window.lucide) lucide.createIcons();
        }
    };

    liveRecognition.onresult = event => {
        const spoken = event.results?.[0]?.[0]?.transcript || "";
        if (spoken.trim()) {
            askAboutLiveVideo(spoken);
        }
    };

    liveRecognition.onerror = () => {
        showToast("Não consegui ouvir. Tente falar mais perto do microfone.", "error");
    };

    liveRecognition.onend = () => {
        liveIsListening = false;
        if (liveAskVoiceBtn) {
            liveAskVoiceBtn.innerHTML = '<i data-lucide="mic"></i> Perguntar por Voz';
            if (window.lucide) lucide.createIcons();
        }
        if (liveStream && !liveIsBusy) {
            setLiveStatus("● AO VIVO — PRONTO PARA PERGUNTAR", true);
        }
    };

    liveRecognition.start();
}

// Eventos dos botões da Câmera Ao Vivo
liveToggleCamBtn?.addEventListener("click", () => {
    if (liveStream) stopLiveCamera();
    else startLiveCamera();
});

// Alterna entre câmera traseira ("environment") e frontal ("user")
liveSwitchCamBtn?.addEventListener("click", () => {
    liveFacingMode = liveFacingMode === "environment" ? "user" : "environment";
    if (liveStream) startLiveCamera();
});

liveAskVoiceBtn?.addEventListener("click", startLiveVoiceQuestion);

// Liga/desliga o modo de conversa contínua por voz
liveContinuousBtn?.addEventListener("click", () => {
    liveContinuousMode = !liveContinuousMode;
    liveContinuousBtn.innerHTML = `<i data-lucide="repeat"></i> Contínuo: ${liveContinuousMode ? "ON" : "OFF"}`;
    if (window.lucide) lucide.createIcons();
    if (liveContinuousMode && liveStream && !liveIsListening && !liveIsBusy) {
        startLiveVoiceQuestion();
    }
});

// Interrompe imediatamente a voz da IA e desliga o modo contínuo
liveStopSpeechBtn?.addEventListener("click", () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    liveContinuousMode = false;
    if (liveContinuousBtn) {
        liveContinuousBtn.innerHTML = '<i data-lucide="repeat"></i> Contínuo: OFF';
        if (window.lucide) lucide.createIcons();
    }
});

// Envia pergunta digitada no campo de texto da Câmera Ao Vivo
liveSendTextBtn?.addEventListener("click", () => {
    const text = liveTextInput?.value.trim() || "";
    if (!text) return;
    liveTextInput.value = "";
    askAboutLiveVideo(text);
});

liveTextInput?.addEventListener("keydown", e => {
    if (e.key === "Enter") {
        e.preventDefault();
        liveSendTextBtn?.click();
    }
});

// Expõe controle global para o menu lateral desligar a câmera ao sair da aba
window.NEXUS_LIVE = {
    startLiveCamera,
    stopLiveCamera
};