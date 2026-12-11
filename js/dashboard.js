const toolCards = document.querySelectorAll(".tool-card");
const newChatButton = document.getElementById("newChatButton");
const quickStartChatBtn = document.getElementById("quickStartChatBtn");
const clearChatButton = document.getElementById("clearChatButton");
const clearAllHistoryButton = document.getElementById("clearAllHistoryButton");
const conversationCount = document.getElementById("conversationCount");
const notificationButton = document.getElementById("notificationButton");
const notificationPopover = document.getElementById("notificationPopover");

// Modal de Configurações & Memória
const securityButton = document.getElementById("securityButton");
const settingsModal = document.getElementById("settingsModal");
const closeSettingsModal = document.getElementById("closeSettingsModal");
const cancelSettingsBtn = document.getElementById("cancelSettingsBtn");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");
const settingsStatusBox = document.getElementById("settingsStatusBox");
const userNameInput = document.getElementById("userNameInput");
const userMemoryInput = document.getElementById("userMemoryInput");

function openTool(toolName) {
    navigateTo(toolName, { switchConversation: true });
}

toolCards.forEach(card => {
    card.addEventListener("click", () => openTool(card.dataset.tool));
});

function startNewConversation() {
    const targetTool = currentTool || "chat";
    navigateTo(targetTool, { switchConversation: false });
    resetChatView();
    renderHistory();
    updateConversationCount();
    messageInput?.focus();
}

quickStartChatBtn?.addEventListener("click", startNewConversation);

function updateConversationCount() {
    if (conversationCount) {
        conversationCount.textContent = getAllConversations().length;
    }
}

function clearConversation() {
    if (!currentConversationId) {
        resetChatView();
        return;
    }

    const confirmed = confirm("Deseja excluir esta conversa?");
    if (!confirmed) return;

    deleteConversation(currentConversationId);
    resetChatView();
    renderHistory();
    updateConversationCount();
    showToast("Conversa excluída.");
}

clearAllHistoryButton?.addEventListener("click", () => {
    if (getAllConversations().length === 0) return;

    const confirmed = confirm("Deseja apagar todas as conversas do histórico?");
    if (!confirmed) return;

    clearAllConversations();
    resetChatView();
    renderHistory();
    updateConversationCount();
    showToast("Todo o histórico foi apagado.");
});

notificationButton?.addEventListener("click", e => {
    e.stopPropagation();
    notificationPopover?.classList.toggle("hidden");
});

document.addEventListener("click", e => {
    if (
        notificationPopover &&
        !notificationPopover.contains(e.target) &&
        !notificationButton?.contains(e.target)
    ) {
        notificationPopover.classList.add("hidden");
    }
});

// Modal de Configurações, Memória e Diagnóstico da API
async function openSettingsModal() {
    const prefs = getUserPrefs();
    if (userNameInput) userNameInput.value = prefs.name;
    if (userMemoryInput) userMemoryInput.value = prefs.memory;

    settingsModal?.classList.remove("hidden");

    if (settingsStatusBox) {
        settingsStatusBox.innerHTML = "Verificando conexão com o servidor...";
        try {
            const res = await fetch("/api/status");
            const data = await res.json();
            const list = (data.providers || [])
                .map(p => `${p.name} (${p.defaultModel})`)
                .join(" + ");

            settingsStatusBox.innerHTML =
                `<strong>Status:</strong> ${data.status === "online" ? "🟢 Online" : "🟡 Chave ausente"}<br>` +
                `<strong>Provedor ativo:</strong> ${data.provider} • <code>${data.model}</code><br>` +
                `<strong>Fila gratuita configurada:</strong> ${list || "Nenhum (.env)"}`;
        } catch {
            settingsStatusBox.innerHTML =
                `<strong>Status:</strong> 🔴 Servidor offline<br>Execute <code>npm start</code> no terminal para iniciar a NEXUS.`;
        }
    }
}

function hideSettingsModal() {
    settingsModal?.classList.add("hidden");
}

securityButton?.addEventListener("click", openSettingsModal);
closeSettingsModal?.addEventListener("click", hideSettingsModal);
cancelSettingsBtn?.addEventListener("click", hideSettingsModal);

settingsModal?.addEventListener("click", e => {
    if (e.target === settingsModal) hideSettingsModal();
});

saveSettingsBtn?.addEventListener("click", () => {
    const prefs = saveUserPrefs({
        name: userNameInput?.value.trim() || "Usuário",
        memory: userMemoryInput?.value.trim() || ""
    });
    const sidebarUserName = document.getElementById("sidebarUserName");
    if (sidebarUserName) sidebarUserName.textContent = prefs.name;
    hideSettingsModal();
    showToast("Preferências e Memória da IA salvas!", "success");
});

newChatButton?.addEventListener("click", startNewConversation);
clearChatButton?.addEventListener("click", clearConversation);