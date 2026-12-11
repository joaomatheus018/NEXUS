const HISTORY_STORAGE_KEY = "nexus_conversations";
const USER_PREFS_KEY = "nexus_user_prefs";

// Preferências e memória permanente do usuário
function getUserPrefs() {
    try {
        const saved = localStorage.getItem(USER_PREFS_KEY);
        const parsed = saved ? JSON.parse(saved) : {};
        return {
            name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : "Usuário",
            memory: typeof parsed.memory === "string" ? parsed.memory : "",
            highContrast: Boolean(parsed.highContrast)
        };
    } catch {
        return { name: "Usuário", memory: "", highContrast: false };
    }
}

function saveUserPrefs(partial) {
    const updated = { ...getUserPrefs(), ...partial };
    try {
        localStorage.setItem(USER_PREFS_KEY, JSON.stringify(updated));
    } catch (error) {
        console.error("Erro ao salvar preferências:", error);
    }
    return updated;
}

// Busca todas as conversas salvas no localStorage
function getAllConversations() {
    try {
        const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
        const parsed = saved ? JSON.parse(saved) : [];
        return Array.isArray(parsed)
            ? parsed.filter(item => item && typeof item.id === "string")
            : [];
    } catch (error) {
        console.error("Erro ao recuperar histórico:", error);
        return [];
    }
}

function saveAllConversations(conversations) {
    try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(conversations));
        return true;
    } catch (error) {
        console.error("Erro ao salvar histórico:", error);
        return false;
    }
}

function cleanupEmptyConversations() {
    const conversations = getAllConversations();
    const cleaned = conversations.filter(
        item => Array.isArray(item.messages) && item.messages.length > 0
    );

    if (cleaned.length !== conversations.length) {
        saveAllConversations(cleaned);
    }
}

function createConversation(toolId = "chat") {
    const now = new Date().toISOString();
    const id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const conversation = {
        id,
        toolId,
        title: "Nova conversa",
        favorite: false,
        messages: [],
        createdAt: now,
        updatedAt: now
    };

    const conversations = getAllConversations();
    conversations.unshift(conversation);
    saveAllConversations(conversations);
    return conversation;
}

function getConversationById(id) {
    if (!id) return null;
    return getAllConversations().find(item => item.id === id) || null;
}

function getLatestConversationByTool(toolId) {
    return (
        getAllConversations().find(item => (item.toolId || "chat") === toolId) || null
    );
}

function updateConversation(id, updates) {
    const conversations = getAllConversations();
    const index = conversations.findIndex(item => item.id === id);
    if (index === -1) return null;

    conversations[index] = {
        ...conversations[index],
        ...updates,
        updatedAt: new Date().toISOString()
    };

    saveAllConversations(conversations);
    return conversations[index];
}

function toggleFavoriteConversation(id) {
    const conv = getConversationById(id);
    if (!conv) return null;
    return updateConversation(id, { favorite: !conv.favorite });
}

function addMessageToConversation(id, message) {
    const conversation = getConversationById(id);
    if (!conversation) return null;

    const msgId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    conversation.messages.push({
        id: msgId,
        role: message.role,
        content: message.content,
        isError: Boolean(message.isError),
        meta: message.meta || null,
        createdAt: new Date().toISOString()
    });

    if (conversation.title === "Nova conversa" && message.role === "user") {
        conversation.title = message.content.replace(/\s+/g, " ").trim().slice(0, 44);
    }

    return updateConversation(id, conversation);
}

function deleteConversation(id) {
    const filtered = getAllConversations().filter(item => item.id !== id);
    return saveAllConversations(filtered);
}

function clearAllConversations() {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
    return true;
}

// Renderiza o histórico com filtro de busca e selo do módulo
function renderHistory(filterText = "") {
    const historyList = document.getElementById("historyList");
    const searchInput = document.getElementById("historySearchInput");
    if (!historyList) return;

    cleanupEmptyConversations();

    const query = (filterText || searchInput?.value || "").trim().toLowerCase();

    const conversations = [...getAllConversations()]
        .filter(conv => {
            if (!query) return true;
            const inTitle = (conv.title || "").toLowerCase().includes(query);
            const inTool = (typeof getToolName === "function" ? getToolName(conv.toolId) : "").toLowerCase().includes(query);
            return inTitle || inTool;
        })
        .sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)));

    historyList.innerHTML = "";

    if (conversations.length === 0) {
        const emptyMessage = document.createElement("p");
        emptyMessage.className = "empty-history";
        emptyMessage.textContent = query ? "Nenhuma conversa encontrada" : "Nenhuma conversa ainda";
        historyList.appendChild(emptyMessage);
        return;
    }

    conversations.forEach(conversation => {
        const row = document.createElement("div");
        row.className = "history-row";
        if (typeof currentConversationId !== "undefined" && conversation.id === currentConversationId) {
            row.classList.add("active");
        }

        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "history-item";

        const icon = document.createElement("i");
        icon.setAttribute(
            "data-lucide",
            conversation.favorite ? "star" : "message-square"
        );
        if (conversation.favorite) {
            icon.classList.add("fav-star");
        }

        const metaWrap = document.createElement("div");
        metaWrap.className = "history-item-meta";

        const title = document.createElement("span");
        title.className = "history-item-title";
        title.textContent = conversation.title;

        const tag = document.createElement("span");
        tag.className = "history-item-tag";
        tag.textContent = typeof getToolName === "function" ? getToolName(conversation.toolId || "chat") : "Chat IA";

        metaWrap.appendChild(title);
        metaWrap.appendChild(tag);

        openBtn.appendChild(icon);
        openBtn.appendChild(metaWrap);
        openBtn.addEventListener("click", () => loadConversation(conversation.id));

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "history-delete-btn";
        deleteBtn.title = "Excluir conversa";
        deleteBtn.setAttribute("aria-label", "Excluir conversa");
        deleteBtn.innerHTML = '<i data-lucide="trash-2"></i>';

        deleteBtn.addEventListener("click", event => {
            event.stopPropagation();
            deleteConversation(conversation.id);

            if (typeof currentConversationId !== "undefined" && currentConversationId === conversation.id) {
                resetChatView();
            }

            renderHistory();
            updateConversationCount();
            window.showToast?.("Conversa excluída.");
        });

        row.appendChild(openBtn);
        row.appendChild(deleteBtn);
        historyList.appendChild(row);
    });

    if (window.lucide) {
        lucide.createIcons();
    }
}