// Verifica se o site está a correr localmente (localhost) ou hospedado na nuvem (Netlify)
function isLocalhostHost() {
    const host = window.location?.hostname || "";
    return host === "localhost" || host === "127.0.0.1" || host === "";
}

// Consulta o estado do backend (/api/status) e atualiza os indicadores visuais da Topbar e do Dashboard
async function checkServerHealth() {
    const statusText = document.getElementById("statusText");
    const statusDot = document.getElementById("statusDot");
    const modelLabel = document.getElementById("modelLabel");
    const dashboardAiStatus = document.getElementById("dashboardAiStatus");
    const dashboardProvider = document.getElementById("dashboardProvider");

    // Se estiver hospedado no Netlify, não existe rota /api/status (apenas funções serverless), então marca como Online
    if (!isLocalhostHost()) {
        if (statusText) statusText.textContent = "Online (Netlify)";
        if (modelLabel) modelLabel.textContent = "Netlify Fn";
        if (dashboardProvider) dashboardProvider.textContent = "Netlify / Multi";
        if (dashboardAiStatus) {
            dashboardAiStatus.textContent = "Online";
            dashboardAiStatus.classList.remove("error-text");
        }
        if (statusDot) statusDot.style.background = "#10f5a0";
        return;
    }

    try {
        const res = await fetch("/api/status");
        const data = await res.json();

        if (data.status === "online") {
            if (statusText) statusText.textContent = "IA online";
            if (modelLabel) modelLabel.textContent = (data.model || "").split("/").pop();
            if (dashboardProvider) dashboardProvider.textContent = data.provider || "Ativo";
            if (dashboardAiStatus) {
                dashboardAiStatus.textContent = "Online";
                dashboardAiStatus.classList.remove("error-text");
            }
            if (statusDot) statusDot.style.background = "#10f5a0";
        } else {
            if (statusText) statusText.textContent = "Sem chave .env";
            if (modelLabel) modelLabel.textContent = "Configurar .env";
            if (dashboardProvider) dashboardProvider.textContent = "Não configurado";
            if (dashboardAiStatus) {
                dashboardAiStatus.textContent = "Chave pendente";
                dashboardAiStatus.classList.add("error-text");
            }
            if (statusDot) statusDot.style.background = "#FFB020";
        }
    } catch {
        if (statusText) statusText.textContent = "Servidor offline";
        if (modelLabel) modelLabel.textContent = "npm start";
        if (dashboardProvider) dashboardProvider.textContent = "Offline";
        if (dashboardAiStatus) {
            dashboardAiStatus.textContent = "Offline";
            dashboardAiStatus.classList.add("error-text");
        }
        if (statusDot) statusDot.style.background = "#FF4D6D";
    }
}

// Alternador de Modo Alto Contraste / Leitura
function initContrastToggle() {
    const contrastBtn = document.getElementById("contrastToggleBtn");
    const prefs = getUserPrefs();

    const applyContrast = enabled => {
        document.body.classList.toggle("high-contrast", enabled);
        contrastBtn?.classList.toggle("active", enabled);
    };

    // Restaura a preferência de alto contraste guardada anteriormente
    applyContrast(prefs.highContrast);

    contrastBtn?.addEventListener("click", () => {
        const next = !document.body.classList.contains("high-contrast");
        applyContrast(next);
        saveUserPrefs({ highContrast: next });
        showToast(next ? "Modo Alto Contraste ativado." : "Tema espacial padrão restaurado.");
    });
}

// Atalhos de teclado globais (Ctrl+K nova conversa, Esc fecha modais)
document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        startNewConversation();
    }
    if (e.key === "Escape") {
        document.getElementById("settingsModal")?.classList.add("hidden");
        document.getElementById("notificationPopover")?.classList.add("hidden");
    }
});

// Inicialização principal da aplicação assim que todo o HTML estiver carregado
document.addEventListener("DOMContentLoaded", () => {
    const prefs = getUserPrefs();
    const sidebarUserName = document.getElementById("sidebarUserName");
    if (sidebarUserName) sidebarUserName.textContent = prefs.name;

    initContrastToggle();
    renderHistory();
    updateConversationCount();
    setCurrentTool("chat", { switchConversation: false });
    checkServerHealth();
});