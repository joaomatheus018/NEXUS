// =========================================
// COMANDOS DE VOZ, UPLOAD E DRAG & DROP (ARQUIVOS + FOTOS)
// =========================================

// Verifica se o navegador suporta a API de reconhecimento de voz (Chrome, Edge, etc.)
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// Variáveis de controle do reconhecimento de voz
let speechRecognition = null;
let isListening = false;

// Referências dos elementos HTML de voz, upload e área de arrastar/soltar
const voiceButton = document.getElementById("voiceButton");
const stopVoiceButton = document.getElementById("stopVoiceButton");
const uploadButton = document.getElementById("uploadButton");
const fileInput = document.getElementById("fileInput");
const chatSectionEl = document.getElementById("chatSection");
const dropzoneOverlay = document.getElementById("dropzoneOverlay");

// Mostra ou esconde o botão "Parar voz/áudio" dependendo se o microfone ou a fala da IA estão ativos
function updateStopButtonVisibility() {
    if (!stopVoiceButton) return;
    const speaking = "speechSynthesis" in window && window.speechSynthesis.speaking;
    stopVoiceButton.classList.toggle("hidden", !isListening && !speaking);
}

// Interrompe imediatamente o microfone e qualquer leitura em voz alta da IA
function stopAllVoiceActivity() {
    if (speechRecognition && isListening) {
        speechRecognition.stop();
    }
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }
    // Restaura o ícone de play no botão da mensagem que estava sendo lida
    if (currentSpeakingBtn) {
        currentSpeakingBtn.innerHTML = '<i data-lucide="play"></i>';
        if (window.lucide) lucide.createIcons();
        currentSpeakingBtn = null;
    }
    isListening = false;
    voiceButton?.classList.remove("active");
    updateStopButtonVisibility();
}

// Inicia o microfone para transcrever a fala do usuário e enviar direto ao chat
function startVoiceRecognition() {
    if (!SpeechRecognition) {
        showToast("Seu navegador não oferece suporte ao reconhecimento de voz.", "error");
        return;
    }

    if (isListening) return;

    speechRecognition = new SpeechRecognition();
    speechRecognition.lang = "pt-BR"; // Define o idioma para português do Brasil
    speechRecognition.interimResults = false; // Só retorna o resultado final da frase
    speechRecognition.continuous = false; // Para automaticamente quando você termina de falar

    // Executado quando o microfone começa a ouvir
    speechRecognition.onstart = () => {
        isListening = true;
        voiceButton?.classList.add("active");
        if (voiceButton) voiceButton.title = "Ouvindo...";
        showToast("Ouvindo sua voz...");
        updateStopButtonVisibility();
    };

    // Executado quando a voz é convertida em texto
    speechRecognition.onresult = event => {
        const transcript = event.results[0][0].transcript;
        if (messageInput) {
            messageInput.value = transcript;
            autoResizeTextarea();
        }
        sendMessage(); // Envia a mensagem transcrita automaticamente
    };

    // Trata erros de permissão ou falha na captura do áudio
    speechRecognition.onerror = event => {
        console.error("Erro no reconhecimento de voz:", event.error);
        showToast("Não foi possível capturar o áudio.", "error");
    };

    // Executado quando o microfone é encerrado
    speechRecognition.onend = () => {
        isListening = false;
        voiceButton?.classList.remove("active");
        if (voiceButton) voiceButton.title = "Comando por voz";
        updateStopButtonVisibility();
    };

    speechRecognition.start();
}

// Vincula os botões de iniciar e parar voz
voiceButton?.addEventListener("click", startVoiceRecognition);
stopVoiceButton?.addEventListener("click", stopAllVoiceActivity);

// Verifica periodicamente o status da fala para manter o botão "Parar" sincronizado
setInterval(updateStopButtonVisibility, 400);

// =========================================
// UPLOAD E DRAG & DROP DE ARQUIVOS E FOTOS
// =========================================

// Lista de extensões de texto e código permitidas para anexo
const ALLOWED_EXTENSIONS = [
    ".txt", ".md", ".csv", ".json", ".js", ".ts", ".jsx", ".tsx",
    ".html", ".css", ".py", ".sql", ".xml", ".yaml", ".yml"
];

// Formata o tamanho do arquivo em B, KB ou MB para exibir no chip de anexo
function formatFileSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Valida e lê um arquivo de texto/código selecionado ou arrastado para o chat
async function handleSelectedFile(file) {
    if (!file) return;

    // Se o usuário escolher uma imagem por engano aqui, redireciona para o módulo de fotos
    if (file.type.startsWith("image/")) {
        window.NEXUS_CAMERA?.processImageFile(file);
        showToast("Foto anexada! Digite sua pergunta e envie.", "success");
        return;
    }

    const dotIndex = file.name.lastIndexOf(".");
    const extension = dotIndex !== -1 ? file.name.slice(dotIndex).toLowerCase() : "";

    if (!ALLOWED_EXTENSIONS.includes(extension)) {
        showToast("Formato não suportado. Envie fotos, texto, CSV, JSON ou código.", "error");
        return;
    }

    if (file.size > 350_000) {
        showToast("Arquivo muito grande (máximo 350 KB para análise otimizada).", "error");
        return;
    }

    try {
        const content = await file.text(); // Lê o conteúdo do arquivo como texto
        setPendingAttachment({
            name: file.name,
            sizeLabel: formatFileSize(file.size),
            content: content.slice(0, 28000) // Limita o tamanho para caber no contexto da IA
        });
        showToast(`Arquivo "${file.name}" anexado!`, "success");
    } catch (error) {
        console.error("Erro ao ler arquivo:", error);
        showToast("Não foi possível ler o arquivo.", "error");
    }
}

// Abre o seletor de arquivos ao clicar no botão de upload
uploadButton?.addEventListener("click", () => fileInput?.click());

// Processa o arquivo escolhido no seletor e limpa o input para permitir reenvio do mesmo arquivo
fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    await handleSelectedFile(file);
    fileInput.value = "";
});

// Contador para evitar que o overlay pisque ao arrastar sobre elementos filhos do chat
let dragCounter = 0;

// Exibe a tela de "Solte seu arquivo ou foto aqui" ao arrastar algo para o chat
chatSectionEl?.addEventListener("dragenter", e => {
    e.preventDefault();
    dragCounter++;
    dropzoneOverlay?.classList.remove("hidden");
});

// Permite o evento de soltar (drop) na área do chat
chatSectionEl?.addEventListener("dragover", e => {
    e.preventDefault();
});

// Esconde o overlay quando o usuário tira o arquivo da área do chat
chatSectionEl?.addEventListener("dragleave", e => {
    e.preventDefault();
    dragCounter = Math.max(0, dragCounter - 1);
    if (dragCounter === 0) {
        dropzoneOverlay?.classList.add("hidden");
    }
});

// Recebe o arquivo ou foto solto no chat e encaminha para o módulo correto
chatSectionEl?.addEventListener("drop", async e => {
    e.preventDefault();
    dragCounter = 0;
    dropzoneOverlay?.classList.add("hidden");

    const file = e.dataTransfer?.files?.[0];
    if (!file) return;

    if (file.type.startsWith("image/")) {
        window.NEXUS_CAMERA?.processImageFile(file); // Anexa foto para análise visual
        showToast("Foto anexada! Digite sua pergunta e envie.", "success");
    } else {
        await handleSelectedFile(file); // Anexa arquivo de texto ou código
    }
});
