// =========================================
// CONTROLE DO MENU LATERAL (SIDEBAR) E NAVEGAÇÃO
// =========================================

// Referências dos elementos do menu lateral e das secções principais da página
const sidebar = document.getElementById("sidebar");
const menuToggle = document.getElementById("menuToggle");
const sidebarClose = document.getElementById("sidebarClose");
const sidebarBackdrop = document.getElementById("sidebarBackdrop");
const dashboardSection = document.getElementById("dashboardSection");
const chatSection = document.getElementById("chatSection");
const liveSection = document.getElementById("liveSection");
const currentPage = document.getElementById("currentPage");
const historySearchInput = document.getElementById("historySearchInput");

// Abre o menu no celular
function openSidebar() {
    sidebar?.classList.add("open");
    sidebarBackdrop?.classList.add("visible");
}

// Fecha o menu no celular
function closeSidebar() {
    sidebar?.classList.remove("open");
    sidebarBackdrop?.classList.remove("visible");
}

menuToggle?.addEventListener("click", openSidebar);
sidebarClose?.addEventListener("click", closeSidebar);
sidebarBackdrop?.addEventListener("click", closeSidebar);

// Filtra o histórico conforme você digita na barra de pesquisa da sidebar
historySearchInput?.addEventListener("input", () => {
    renderHistory(historySearchInput.value);
});

// Alterna entre Dashboard, Câmera Ao Vivo e módulos de Chat
function navigateTo(section, options = {}) {
    const { switchConversation = true } = options;

    // Esconde todas as telas principais antes de mostrar a escolhida
    dashboardSection?.classList.add("hidden");
    chatSection?.classList.add("hidden");
    liveSection?.classList.add("hidden");

    // Se sair da Câmera Ao Vivo, desliga câmera e microfone automaticamente
    if (section !== "live") {
        window.NEXUS_LIVE?.stopLiveCamera();
    }

    // Atualiza o botão ativo no menu lateral
    document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
    document.querySelector(`.nav-item[data-section="${section}"]`)?.classList.add("active");

    if (section === "dashboard") {
        dashboardSection?.classList.remove("hidden");
        if (currentPage) currentPage.textContent = "Dashboard";
    } else if (section === "live") {
        liveSection?.classList.remove("hidden");
        if (currentPage) currentPage.textContent = "Câmera Ao Vivo";
    } else {
        chatSection?.classList.remove("hidden");
        if (currentPage) currentPage.textContent = NEXUS_TOOLS[section]?.name || "Chat IA";
        setCurrentTool(section, { switchConversation });
    }

    closeSidebar();
}

// Clique nos itens do menu lateral
document.querySelectorAll(".nav-item").forEach(item => {
    item.addEventListener("click", () => navigateTo(item.dataset.section));
});