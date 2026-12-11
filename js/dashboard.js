// Referências aos cartões de ferramentas e botões principais do Dashboard e Histórico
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

// Navega para o módulo selecionado no cartão do Dashboard
function openTool(toolName) {
    navigateTo(toolName, { switchConversation: true });
}

// Liga o evento de clique em cada um dos 7 cartões de módulos do Dashboard
toolCards.forEach(card => {
    card.addEventListener("click", () => openTool(card.dataset.tool));
});

// Inicia uma nova conversa limpa no módulo atual (ou no Chat IA por padrão)
function startNewConversation() {
    const targetTool = currentTool || "chat";
    navigateTo(targetTool, { switchConversation: false });
    resetChatView();
    renderHistory();
    updateConversationCount();
    messageInput?.focus();
}

quickStartChatBtn?.addEventListener("click", startNewConversation);

// Atualiza o contador numérico de conversas salvas no cartão de estatísticas do Dashboard
function updateConversationCount() {
    if (conversationCount) {
        conversationCount.textContent = getAllConversations().length;
    }
}

// Exclui apenas a conversa atualmente aberta após confirmação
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

// Apaga todo o histórico de conversas guardado no localStorage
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

// Abre ou fecha o popover da Central de Avisos no topo direito
notificationButton?.addEventListener("click", e => {
    e.stopPropagation();
    notificationPopover?.classList.toggle("hidden");
});

// Fecha o popover de notificações se o utilizador clicar fora dele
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
// Preenche os campos com as preferências atuais e consulta /api/status em tempo real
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

// Fecha o modal de configurações
function hideSettingsModal() {
    settingsModal?.classList.add("hidden");
}

securityButton?.addEventListener("click", openSettingsModal);
closeSettingsModal?.addEventListener("click", hideSettingsModal);
cancelSettingsBtn?.addEventListener("click", hideSettingsModal);

// Fecha o modal ao clicar no fundo escuro fora do cartão
settingsModal?.addEventListener("click", e => {
    if (e.target === settingsModal) hideSettingsModal();
});

// Guarda o nome do utilizador e a memória permanente da IA no localStorage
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