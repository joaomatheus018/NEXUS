// =========================================
// CONTROLE PRINCIPAL DO CHAT, STREAMING, KATEX E UI
// =========================================

// Referências dos elementos principais da interface do chat
const messageInput = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");
const stopGenButton = document.getElementById("stopGenButton");
const chatMessages = document.getElementById("chatMessages");
const favoriteChatButton = document.getElementById("favoriteChatButton");
const downloadChatButton = document.getElementById("downloadChatButton");
const scrollBottomBtn = document.getElementById("scrollBottomBtn");
const aiModeSelector = document.getElementById("aiModeSelector");
const attachmentPreview = document.getElementById("attachmentPreview");
const attachmentFileName = document.getElementById("attachmentFileName");
const removeAttachmentBtn = document.getElementById("removeAttachmentBtn");

// Variáveis de estado da sessão atual do chat
let currentTool = "chat";
let currentAIMode = "balanced";
let currentConversationId = null;
let isProcessing = false;
let currentSpeakingBtn = null;
let activeAbortController = null;
let pendingAttachment = null;

// Exibe uma notificação flutuante temporária (Toast) no canto da tela
function showToast(message, type = "info") {
    const container = document.getElementById("toastContainer");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateY(8px)";
        toast.style.transition = "0.22s ease";
        setTimeout(() => toast.remove(), 220);
    }, 3000);
}
window.showToast = showToast;

// Textos, ícones e sugestões rápidas de cada módulo na tela inicial do chat
const TOOL_UI_CONFIG = {
    chat: {
        subtitle: "Conversa geral + Dados em tempo real + Visão IA",
        placeholder: "Pergunte algo ou cole/envie uma foto (ex: resolva esta conta)...",
        welcomeTitle: "Olá! Eu sou a NEXUS.",
        welcomeDesc: "Pergunte sobre qualquer tema, envie fotos para identificar objetos/carros ou resolver equações passo a passo.",
        icon: "assets/icons/chat.png",
        prompts: [
            "Como está o clima agora em São Paulo?",
            "Quanto está o dólar e o bitcoin hoje?",
            "Crie um plano de estudos de 30 dias para aprender JavaScript"
        ]
    },
    codigo: {
        subtitle: "Modo Assistente de Código • Syntax Highlight",
        placeholder: "Cole um código, peça uma função ou descreva um bug...",
        welcomeTitle: "Assistente de Código",
        welcomeDesc: "Peça códigos completos, refatorações, revisão de segurança ou correção de erros.",
        icon: "assets/icons/codigo.png",
        prompts: [
            "Crie uma API REST limpa em Node.js com Express",
            "Compare Flexbox e CSS Grid em uma tabela com exemplos",
            "Escreva uma função JS para validar CPF com explicação"
        ]
    },
    resumo: {
        subtitle: "Modo Resumir Textos",
        placeholder: "Cole aqui o texto longo ou anexe um arquivo para resumir...",
        welcomeTitle: "Resumidor Inteligente",
        welcomeDesc: "Envie artigos, notas ou documentos extensos para extrair ideia central, tópicos e ações.",
        icon: "assets/icons/resumo.png",
        prompts: [
            "Resuma a história da Inteligência Artificial em 5 marcos",
            "Crie um modelo de resumo executivo para reuniões"
        ]
    },
    ideias: {
        subtitle: "Modo Gerador de Ideias",
        placeholder: "Sobre qual tema, negócio ou projeto você quer gerar ideias?",
        welcomeTitle: "Gerador de Ideias",
        welcomeDesc: "Desbloqueie projetos inovadores, nomes marcantes, roteiros e planos de ação.",
        icon: "assets/icons/ideias.png",
        prompts: [
            "5 ideias de projetos web futuristas para portfólio",
            "Sugira 8 nomes criativos para um app de produtividade com IA",
            "Ideias de automações úteis em Node.js para ganhar tempo"
        ]
    },
    terminal: {
        subtitle: "Modo Terminal • Simulação Segura",
        placeholder: "Digite um comando (ex: git rebase -i, docker ps, chmod 755)...",
        welcomeTitle: "Terminal NEXUS",
        welcomeDesc: "Entenda flags, valide comandos de CLI e visualize saídas simuladas com segurança.",
        icon: "assets/icons/terminal.png",
        prompts: [
            "Explique git status && git log --oneline -n 5",
            "Como encerrar um processo travado na porta 3000?",
            "Explique permissões chmod 755 vs 644 no Linux"
        ]
    },
    arquivos: {
        subtitle: "Modo Análise de Arquivos • Arraste e solte",
        placeholder: "Arraste um arquivo para cá ou digite o que deseja analisar...",
        welcomeTitle: "Analisador de Arquivos",
        welcomeDesc: "Arraste arquivos TXT, MD, CSV, JSON ou código fonte diretamente nesta tela.",
        icon: "assets/icons/arquivos.png",
        prompts: [
            "Quais formatos de arquivo você consegue analisar?",
            "Crie um exemplo de package.json bem estruturado"
        ]
    }
};

// =========================================
// ANEXOS DE ARQUIVOS DE TEXTO/CÓDIGO
// =========================================

// Guarda o arquivo anexado e mostra a barra de identificação acima do campo de texto
function setPendingAttachment(fileObj) {
    pendingAttachment = fileObj;
    if (attachmentPreview && attachmentFileName) {
        attachmentFileName.textContent = `${fileObj.name} (${fileObj.sizeLabel})`;
        attachmentPreview.classList.remove("hidden");
    }
    messageInput?.focus();
}

// Remove o arquivo pendente da memória e oculta a barra de anexo
function clearPendingAttachment() {
    pendingAttachment = null;
    attachmentPreview?.classList.add("hidden");
}

removeAttachmentBtn?.addEventListener("click", clearPendingAttachment);

// =========================================
// AUTO-EXPANSÃO DO CAMPO DE TEXTO
// =========================================

// Ajusta dinamicamente a altura do textarea conforme o usuário digita (até 180px)
function autoResizeTextarea() {
    if (!messageInput) return;
    messageInput.style.height = "auto";
    messageInput.style.height = `${Math.min(messageInput.scrollHeight, 180)}px`;
}

messageInput?.addEventListener("input", autoResizeTextarea);

// =========================================
// FORMATADOR MARKDOWN + HIGHLIGHT.JS + KATEX
// =========================================

// Converte caracteres especiais em entidades HTML seguras para evitar injeção de código (XSS)
function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// Protege fórmulas matemáticas ($...$, $$...$$, \(...\), \[...\]) antes de escapar o HTML
function extractMathTokens(text) {
    const tokens = [];
    const regex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\$)\$(?!\$)(?:\\.|[^$\n])+?(?<!\$)\$(?!\$))/g;

    const protectedText = String(text).replace(regex, match => {
        const key = `@@KATEX_TOKEN_${tokens.length}@@`;
        tokens.push({ key, raw: match });
        return key;
    });

    return { protectedText, tokens };
}

// Renderiza cada fórmula protegida usando KaTeX e reinsere no HTML final
function restoreMathTokens(html, tokens) {
    let output = html;
    for (const { key, raw } of tokens) {
        let normalized = raw.trim();

        if (normalized.startsWith("\\[") && normalized.endsWith("\\]")) {
            normalized = `$$${normalized.slice(2, -2).trim()}$$`;
        } else if (normalized.startsWith("\\(") && normalized.endsWith("\\)")) {
            normalized = `$${normalized.slice(2, -2).trim()}$`;
        }

        normalized = normalized.replace(/\\\\(frac|sqrt|times|text|left|right|cdot|div|sum|int)\b/g, "\\$1");

        if (typeof window.katex !== "undefined") {
            try {
                const isBlock = normalized.startsWith("$$") && normalized.endsWith("$$");
                const mathExpr = isBlock
                    ? normalized.slice(2, -2).trim()
                    : normalized.startsWith("$") && normalized.endsWith("$")
                        ? normalized.slice(1, -1).trim()
                        : normalized;

                const rendered = window.katex.renderToString(mathExpr, {
                    displayMode: isBlock,
                    throwOnError: false,
                    strict: false
                });

                output = output.split(key).join(rendered);
                continue;
            } catch {
                // Em caso de expressão incompleta durante streaming, cai para o delimitador normal
            }
        }

        output = output.split(key).join(escapeHtml(normalized));
    }
    return output;
}

// Formata elementos inline (código `...`, negrito **...**, itálico *...* e matemática)
function formatInlineMarkdown(rawLine) {
    const { protectedText, tokens } = extractMathTokens(rawLine);

    let html = escapeHtml(protectedText);
    html = html.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
    html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/(^|[^*\\])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");

    return restoreMathTokens(html, tokens);
}

// Varre o container da resposta para converter qualquer fórmula LaTeX restante com KaTeX
function renderMathWithKaTeX(container) {
    if (!container) return;

    if (typeof window.renderMathInElement === "function") {
        try {
            window.renderMathInElement(container, {
                delimiters: [
                    { left: "$$", right: "$$", display: true },
                    { left: "$", right: "$", display: false },
                    { left: "\\[", right: "\\]", display: true },
                    { left: "\\(", right: "\\)", display: false }
                ],
                ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"],
                throwOnError: false,
                strict: false
            });
        } catch {
            // Ignora falhas de sintaxe temporárias
        }
    }
}

// Converte a resposta Markdown da IA em elementos HTML estruturados (blocos de código com botão copiar + texto)
function renderFormattedContent(container, content, isError = false, isStreaming = false) {
    container.innerHTML = "";

    if (isError) {
        const p = document.createElement("p");
        p.textContent = content;
        container.appendChild(p);
        return;
    }

    const codeBlockRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)(?:```|$)/g;
    let lastIndex = 0;
    let match;

    while ((match = codeBlockRegex.exec(content)) !== null) {
        const beforeText = content.slice(lastIndex, match.index);
        if (beforeText.trim()) {
            appendTextBlocks(container, beforeText);
        }

        const lang = (match[1] || "texto").trim().toLowerCase();
        const codeText = match[2].replace(/\n$/, "");

        const wrapper = document.createElement("div");
        wrapper.className = "code-block-card";

        const header = document.createElement("div");
        header.className = "code-block-header";

        const langSpan = document.createElement("span");
        langSpan.textContent = lang;

        // Botão de cópia em 1 clique dentro de cada bloco de código
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "copy-code-btn";
        copyBtn.textContent = "Copiar";
        copyBtn.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(codeText);
                copyBtn.textContent = "Copiado!";
                showToast("Código copiado!", "success");
                setTimeout(() => {
                    copyBtn.textContent = "Copiar";
                }, 1500);
            } catch {
                copyBtn.textContent = "Erro";
            }
        });

        header.appendChild(langSpan);
        header.appendChild(copyBtn);

        const pre = document.createElement("pre");
        const code = document.createElement("code");
        if (lang && lang !== "texto") {
            code.className = `language-${lang}`;
        }
        code.textContent = codeText;
        pre.appendChild(code);

        // Aplica cores de sintaxe via Highlight.js quando a resposta termina de carregar
        if (window.hljs && !isStreaming) {
            try {
                window.hljs.highlightElement(code);
            } catch {
                // Ignora linguagens não suportadas
            }
        }

        wrapper.appendChild(header);
        wrapper.appendChild(pre);
        container.appendChild(wrapper);

        lastIndex = codeBlockRegex.lastIndex;
    }

    const remainingText = content.slice(lastIndex);
    if (remainingText.trim()) {
        appendTextBlocks(container, remainingText);
    }

    if (!container.children.length) {
        const p = document.createElement("p");
        p.innerHTML = formatInlineMarkdown(content);
        container.appendChild(p);
    }

    renderMathWithKaTeX(container);

    // Mostra cursor pulsante enquanto a resposta ainda está sendo digitada
    if (isStreaming && container.lastElementChild) {
        container.lastElementChild.classList.add("streaming-cursor");
    }
}

// Interpreta tabelas Markdown, títulos, citações, listas ordenadas/com marcadores e parágrafos
function appendTextBlocks(container, rawText) {
    const lines = rawText.split("\n");
    let currentList = null;
    let currentListType = null;
    let i = 0;

    const flushList = () => {
        if (currentList) {
            container.appendChild(currentList);
            currentList = null;
            currentListType = null;
        }
    };

    while (i < lines.length) {
        const trimmed = lines[i].trim();

        if (!trimmed) {
            flushList();
            i++;
            continue;
        }

        // Detecta tabelas Markdown (linhas separadas por "|")
        if (
            trimmed.includes("|") &&
            i + 1 < lines.length &&
            /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
        ) {
            flushList();
            const tableWrap = document.createElement("div");
            tableWrap.className = "table-wrapper";
            const table = document.createElement("table");
            table.className = "reply-table";

            const parseRow = rowStr =>
                rowStr
                    .replace(/^\||\|$/g, "")
                    .split("|")
                    .map(cell => cell.trim());

            const headers = parseRow(trimmed);
            const thead = document.createElement("thead");
            const headTr = document.createElement("tr");
            headers.forEach(h => {
                const th = document.createElement("th");
                th.innerHTML = formatInlineMarkdown(h);
                headTr.appendChild(th);
            });
            thead.appendChild(headTr);
            table.appendChild(thead);

            const tbody = document.createElement("tbody");
            i += 2;
            while (i < lines.length && lines[i].trim().includes("|")) {
                const cells = parseRow(lines[i].trim());
                const tr = document.createElement("tr");
                cells.forEach(c => {
                    const td = document.createElement("td");
                    td.innerHTML = formatInlineMarkdown(c);
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
                i++;
            }

            table.appendChild(tbody);
            tableWrap.appendChild(table);
            container.appendChild(tableWrap);
            continue;
        }

        // Linha divisória (--- ou ***)
        if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
            flushList();
            const hr = document.createElement("hr");
            hr.className = "reply-hr";
            container.appendChild(hr);
            i++;
            continue;
        }

        // Cabeçalhos Markdown (# até ######)
        if (/^#{1,6}\s+/.test(trimmed)) {
            flushList();
            const headingText = trimmed.replace(/^#{1,6}\s+/, "");
            const h4 = document.createElement("h4");
            h4.className = "reply-heading";
            h4.innerHTML = formatInlineMarkdown(headingText);
            container.appendChild(h4);
            i++;
            continue;
        }

        // Citações (>)
        if (/^>\s+/.test(trimmed)) {
            flushList();
            const quote = document.createElement("blockquote");
            quote.className = "reply-quote";
            quote.innerHTML = formatInlineMarkdown(trimmed.replace(/^>\s+/, ""));
            container.appendChild(quote);
            i++;
            continue;
        }

        // Listas não ordenadas (*, -, •)
        if (/^(\*|-|•)\s+/.test(trimmed)) {
            if (currentListType !== "ul") {
                flushList();
                currentList = document.createElement("ul");
                currentList.className = "reply-list";
                currentListType = "ul";
            }
            const li = document.createElement("li");
            li.innerHTML = formatInlineMarkdown(trimmed.replace(/^(\*|-|•)\s+/, ""));
            currentList.appendChild(li);
            i++;
            continue;
        }

        // Listas numeradas (1., 2., ...)
        if (/^\d+\.\s+/.test(trimmed)) {
            if (currentListType !== "ol") {
                flushList();
                currentList = document.createElement("ol");
                currentList.className = "reply-list";
                currentListType = "ol";
            }
            const li = document.createElement("li");
            li.innerHTML = formatInlineMarkdown(trimmed.replace(/^\d+\.\s+/, ""));
            currentList.appendChild(li);
            i++;
            continue;
        }

        // Parágrafo comum
        flushList();
        const p = document.createElement("p");
        p.innerHTML = formatInlineMarkdown(trimmed);
        container.appendChild(p);
        i++;
    }

    flushList();
}

// =========================================
// CONTROLE DE TELA, MODOS E FERRAMENTAS
// =========================================

// Restaura a tela de boas-vindas do módulo atual com chips de prompts sugeridos
function resetChatView() {
    currentConversationId = null;
    clearPendingAttachment();
    window.NEXUS_CAMERA?.clearPendingImage();
    const uiCfg = TOOL_UI_CONFIG[currentTool] || TOOL_UI_CONFIG.chat;

    if (chatMessages) {
        const chipsHtml = (uiCfg.prompts || [])
            .map(
                prompt =>
                    `<button type="button" class="quick-prompt-chip">${escapeHtml(prompt)}</button>`
            )
            .join("");

        chatMessages.innerHTML = `
            <div class="welcome-message">
                <div class="welcome-orb">
                    <i data-lucide="sparkles"></i>
                </div>
                <h3>${escapeHtml(uiCfg.welcomeTitle)}</h3>
                <p>${escapeHtml(uiCfg.welcomeDesc)}</p>
                <div class="quick-prompts">${chipsHtml}</div>
            </div>
        `;

        // Clicar em qualquer sugestão preenche o campo e dispara o envio imediatamente
        chatMessages.querySelectorAll(".quick-prompt-chip").forEach(chip => {
            chip.addEventListener("click", () => {
                if (messageInput) {
                    messageInput.value = chip.textContent || "";
                    autoResizeTextarea();
                    sendMessage();
                }
            });
        });

        if (window.lucide) lucide.createIcons();
    }
    syncFavoriteButton();
}

// Cria um novo registro de conversa no histórico para a ferramenta ativa
function startChatConversation() {
    const conversation = createConversation(currentTool);
    currentConversationId = conversation.id;
    renderHistory();
    syncFavoriteButton();
    return conversation;
}

// Troca o módulo ativo (Chat, Código, Resumo, etc.) e carrega a última conversa daquele módulo se existir
function setCurrentTool(toolId, options = {}) {
    const { switchConversation = true } = options;
    currentTool = NEXUS_TOOLS[toolId] ? toolId : "chat";

    const uiCfg = TOOL_UI_CONFIG[currentTool] || TOOL_UI_CONFIG.chat;
    const titleEl = document.getElementById("chatTitle");
    const subtitleEl = document.querySelector(".chat-title span");
    const headerIconImg = document.querySelector(".chat-title-icon img");

    if (titleEl) titleEl.textContent = getToolName(currentTool);
    if (subtitleEl) subtitleEl.textContent = uiCfg.subtitle;
    if (headerIconImg) headerIconImg.src = uiCfg.icon;
    if (messageInput) messageInput.placeholder = uiCfg.placeholder;

    if (switchConversation) {
        const existingConv = getLatestConversationByTool(currentTool);
        if (existingConv && Array.isArray(existingConv.messages) && existingConv.messages.length > 0) {
            currentConversationId = existingConv.id;
            if (chatMessages) {
                chatMessages.innerHTML = "";
                existingConv.messages.forEach(msg => {
                    displayMessage(msg.role, msg.content, Boolean(msg.isError), msg.meta || null);
                });
            }
        } else {
            resetChatView();
        }
        renderHistory();
        syncFavoriteButton();
    }
}

// Atualiza o destaque visual do botão de favoritar conversa
function syncFavoriteButton() {
    if (!favoriteChatButton) return;
    const conv = currentConversationId ? getConversationById(currentConversationId) : null;
    favoriteChatButton.classList.toggle("active", Boolean(conv?.favorite));
}

// Alterna entre os modos Equilibrado, Preciso, Criativo e Turbo
aiModeSelector?.querySelectorAll(".mode-pill").forEach(btn => {
    btn.addEventListener("click", () => {
        aiModeSelector.querySelectorAll(".mode-pill").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        currentAIMode = btn.dataset.mode || "balanced";
        showToast(`Modo alterado para: ${btn.textContent.trim()}`);
    });
});

// Lê, pausa ou retoma a leitura em voz alta de uma resposta específica da IA
function toggleSpeechForText(text, btn) {
    if (!("speechSynthesis" in window)) return;

    if (window.speechSynthesis.speaking && currentSpeakingBtn === btn) {
        if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
            btn.innerHTML = '<i data-lucide="pause"></i>';
        } else {
            window.speechSynthesis.pause();
            btn.innerHTML = '<i data-lucide="play"></i>';
        }
        if (window.lucide) lucide.createIcons();
        return;
    }

    window.speechSynthesis.cancel();
    if (currentSpeakingBtn) {
        currentSpeakingBtn.innerHTML = '<i data-lucide="play"></i>';
    }

    const spokenText = text.replace(/```[\s\S]*?```/g, " bloco de código ").replace(/[#*`|$\\]+/g, "");
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = "pt-BR";
    currentSpeakingBtn = btn;
    btn.innerHTML = '<i data-lucide="pause"></i>';
    if (window.lucide) lucide.createIcons();

    const resetBtn = () => {
        btn.innerHTML = '<i data-lucide="play"></i>';
        if (window.lucide) lucide.createIcons();
        currentSpeakingBtn = null;
    };

    utterance.onend = resetBtn;
    utterance.onerror = resetBtn;
    window.speechSynthesis.speak(utterance);
}

// Alterna os botões entre Enviar e Parar Geração enquanto a IA está respondendo
function setGeneratingState(generating) {
    isProcessing = generating;
    if (sendButton) {
        sendButton.disabled = generating;
        sendButton.classList.toggle("hidden", generating);
    }
    if (stopGenButton) {
        stopGenButton.classList.toggle("hidden", !generating);
    }
}

// Cancela a requisição em andamento quando o usuário clica no botão quadrado de parar
function stopGeneration() {
    if (activeAbortController) {
        activeAbortController.abort();
        activeAbortController = null;
        showToast("Geração interrompida.");
    }
}

stopGenButton?.addEventListener("click", stopGeneration);

// Constrói o elemento HTML de uma bolha de mensagem (usuário ou NEXUS)
function createMessageElement(role, content, isError = false, meta = null) {
    const message = document.createElement("div");
    message.className = `message ${role}${isError ? " error-message" : ""}`;

    const avatar = document.createElement("div");
    avatar.className = "message-avatar";

    const icon = document.createElement("i");
    icon.setAttribute(
        "data-lucide",
        isError ? "alert-triangle" : role === "user" ? "user-round" : "bot"
    );
    avatar.appendChild(icon);

    const messageContent = document.createElement("div");
    messageContent.className = "message-content";

    const headerRow = document.createElement("div");
    headerRow.className = "message-header-row";

    const authorGroup = document.createElement("div");
    authorGroup.className = "message-author-group";

    const name = document.createElement("strong");
    const prefs = typeof getUserPrefs === "function" ? getUserPrefs() : { name: "Usuário" };
    name.textContent = role === "user" ? prefs.name : "NEXUS";
    authorGroup.appendChild(name);

    const metaContainer = document.createElement("div");
    metaContainer.className = "message-author-group";
    authorGroup.appendChild(metaContainer);

    headerRow.appendChild(authorGroup);

    const actions = document.createElement("div");
    actions.className = "message-actions";
    headerRow.appendChild(actions);

    const bodyContainer = document.createElement("div");
    bodyContainer.className = "message-body";

    if (role === "user") {
        const p = document.createElement("p");
        p.textContent = content;
        bodyContainer.appendChild(p);
    } else if (content) {
        renderFormattedContent(bodyContainer, content, isError);
    } else {
        // Animação de 3 pontinhos pulsando enquanto aguarda o primeiro token da IA
        bodyContainer.innerHTML = `<div class="typing-indicator"><span></span><span></span><span></span></div>`;
    }

    messageContent.appendChild(headerRow);
    messageContent.appendChild(bodyContainer);
    message.appendChild(avatar);
    message.appendChild(messageContent);

    if (role === "assistant" && meta) {
        applyMessageMeta(metaContainer, meta);
    }
    if (role === "assistant" && !isError && content) {
        populateAssistantActions(actions, content);
    }

    return { element: message, bodyContainer, metaContainer, actions };
}

// Exibe os selos de fonte em tempo real (ex: Google Search, Visão IA) e o nome do modelo usado
function applyMessageMeta(metaContainer, meta) {
    if (!metaContainer || !meta) return;
    metaContainer.innerHTML = "";

    if (Array.isArray(meta.sources) && meta.sources.length > 0) {
        const pill = document.createElement("span");
        pill.className = "live-source-pill";
        pill.textContent = `Tempo real: ${meta.sources.join(" • ")}`;
        metaContainer.appendChild(pill);
    }

    if (meta.model) {
        const modelPill = document.createElement("span");
        modelPill.className = "model-meta-pill";
        modelPill.textContent = meta.model.split("/").pop();
        modelPill.title = `${meta.provider || "IA"} • ${meta.model}`;
        metaContainer.appendChild(modelPill);
    }
}

// Adiciona os botões de ação (Copiar, Ouvir em voz alta e Regenerar resposta) na mensagem da IA
function populateAssistantActions(actionsEl, content) {
    actionsEl.innerHTML = "";

    const copyMsgBtn = document.createElement("button");
    copyMsgBtn.type = "button";
    copyMsgBtn.className = "mini-action-btn";
    copyMsgBtn.title = "Copiar resposta";
    copyMsgBtn.innerHTML = '<i data-lucide="copy"></i>';
    copyMsgBtn.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(content);
            copyMsgBtn.innerHTML = '<i data-lucide="check"></i>';
            showToast("Resposta copiada!", "success");
            if (window.lucide) lucide.createIcons();
            setTimeout(() => {
                copyMsgBtn.innerHTML = '<i data-lucide="copy"></i>';
                if (window.lucide) lucide.createIcons();
            }, 1500);
        } catch {
            // Ignora falha caso o navegador bloqueie acesso à área de transferência
        }
    });
    actionsEl.appendChild(copyMsgBtn);

    if ("speechSynthesis" in window) {
        const speakBtn = document.createElement("button");
        speakBtn.type = "button";
        speakBtn.className = "mini-action-btn";
        speakBtn.title = "Ouvir / pausar resposta";
        speakBtn.innerHTML = '<i data-lucide="play"></i>';
        speakBtn.addEventListener("click", () => toggleSpeechForText(content, speakBtn));
        actionsEl.appendChild(speakBtn);
    }

    const regenBtn = document.createElement("button");
    regenBtn.type = "button";
    regenBtn.className = "mini-action-btn";
    regenBtn.title = "Gerar nova resposta";
    regenBtn.innerHTML = '<i data-lucide="rotate-cw"></i>';
    regenBtn.addEventListener("click", regenerateLastResponse);
    actionsEl.appendChild(regenBtn);
}

// Insere a mensagem na área de chat e remove a tela de boas-vindas se ela ainda estiver visível
function displayMessage(role, content, isError = false, meta = null) {
    const welcome = chatMessages?.querySelector(".welcome-message");
    if (welcome) welcome.remove();

    const created = createMessageElement(role, content, isError, meta);
    chatMessages?.appendChild(created.element);

    if (window.lucide) lucide.createIcons();
    scrollToBottomIfNear(true);
    return created;
}

// Rola automaticamente para o final do chat se o usuário já estiver perto da base
function scrollToBottomIfNear(force = false) {
    if (!chatMessages) return;
    const distanceFromBottom =
        chatMessages.scrollHeight - chatMessages.scrollTop - chatMessages.clientHeight;
    if (force || distanceFromBottom < 180) {
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
}

// Mostra o botão flutuante de "Ir para o final" quando o usuário rola para cima
chatMessages?.addEventListener("scroll", () => {
    if (!scrollBottomBtn || !chatMessages) return;
    const distanceFromBottom =
        chatMessages.scrollHeight - chatMessages.scrollTop - chatMessages.clientHeight;
    scrollBottomBtn.classList.toggle("hidden", distanceFromBottom < 220);
});

scrollBottomBtn?.addEventListener("click", () => scrollToBottomIfNear(true));

// Gerencia um turno completo de streaming da IA usando requestAnimationFrame para renderização suave
async function executeStreamingTurn(promptText, historySlice, imagePayload = null) {
    setGeneratingState(true);
    activeAbortController = new AbortController();

    const assistantBubble = displayMessage("assistant", "", false, null);
    let latestPartial = "";
    let latestMeta = null;
    let rafPending = false;

    const scheduleRender = () => {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
            rafPending = false;
            renderFormattedContent(assistantBubble.bodyContainer, latestPartial, false, true);
            scrollToBottomIfNear(false);
        });
    };

    try {
        if (typeof streamAIMessage !== "function") {
            throw new Error("Função streamAIMessage não encontrada. Verifique se o script da API foi carregado.");
        }

        const prefs = typeof getUserPrefs === "function" ? getUserPrefs() : {};
        const result = await streamAIMessage({
            message: promptText,
            image: imagePayload,
            toolId: currentTool,
            history: historySlice,
            aiMode: currentAIMode,
            userId: prefs.id || prefs.userId || "anonimo",
            userName: prefs.name || "Visitante",
            signal: activeAbortController.signal,
            onMeta: meta => {
                latestMeta = meta;
                applyMessageMeta(assistantBubble.metaContainer, meta);
                const modelLabel = document.getElementById("modelLabel");
                if (modelLabel && meta?.model) {
                    modelLabel.textContent = meta.model.split("/").pop();
                }
            },
            onDelta: accumulated => {
                latestPartial = accumulated;
                scheduleRender();
            }
        });

        const safeResult = result && typeof result === "object" ? result : {};

        if (safeResult.aborted) {
            const finalText = latestPartial.trim() || "Geração interrompida pelo usuário.";
            renderFormattedContent(assistantBubble.bodyContainer, finalText, false, false);
            populateAssistantActions(assistantBubble.actions, finalText);
            addMessageToConversation(currentConversationId, {
                role: "assistant",
                content: finalText,
                isError: false,
                meta: latestMeta
            });
        } else if (safeResult.isError) {
            const errText = safeResult.text || "Erro ao obter resposta da IA.";
            assistantBubble.element.classList.add("error-message");
            renderFormattedContent(assistantBubble.bodyContainer, errText, true, false);
            addMessageToConversation(currentConversationId, {
                role: "assistant",
                content: errText,
                isError: true
            });
            showToast(errText, "error");
        } else {
            const finalText = safeResult.text || latestPartial.trim() || "Sem resposta recebida do servidor.";
            renderFormattedContent(assistantBubble.bodyContainer, finalText, false, false);
            populateAssistantActions(assistantBubble.actions, finalText);
            applyMessageMeta(assistantBubble.metaContainer, safeResult.meta || latestMeta);
            addMessageToConversation(currentConversationId, {
                role: "assistant",
                content: finalText,
                isError: false,
                meta: safeResult.meta || latestMeta
            });
        }

        if (window.lucide) lucide.createIcons();
        scrollToBottomIfNear(false);
    } catch (err) {
        const errText = err?.message || "Falha inesperada na comunicação com o chat.";
        assistantBubble.element.classList.add("error-message");
        renderFormattedContent(assistantBubble.bodyContainer, errText, true, false);
        addMessageToConversation(currentConversationId, {
            role: "assistant",
            content: errText,
            isError: true
        });
        showToast(errText, "error");
    } finally {
        activeAbortController = null;
        setGeneratingState(false);
        messageInput?.focus();
        renderHistory();
        updateConversationCount();
        syncFavoriteButton();
    }
}

// Prepara o texto, anexos ou imagens do usuário e inicia o envio para a IA
async function sendMessage() {
    if (isProcessing) return;

    const typedText = messageInput?.value.trim() || "";
    const pendingImg = window.NEXUS_CAMERA?.getPendingImage() || null;

    if (!typedText && !pendingAttachment && !pendingImg) return;

    let finalUserMessage = typedText;
    if (pendingAttachment) {
        const instruction = typedText || `Analise o arquivo ${pendingAttachment.name} de forma clara e completa.`;
        finalUserMessage = `${instruction}\n\n[Arquivo anexado: ${pendingAttachment.name}]\n\`\`\`\n${pendingAttachment.content}\n\`\`\``;
    } else if (pendingImg && !finalUserMessage) {
        finalUserMessage = "Identifique o que aparece nesta imagem com detalhes (nome, modelo, marca ou características).";
    }

    if (!currentConversationId) {
        startChatConversation();
    }

    let displayUserText = typedText || (pendingImg ? "O que é isso?" : "");
    if (pendingAttachment) {
        displayUserText = `${typedText || "Analise este arquivo:"}\n📎 ${pendingAttachment.name}`;
    } else if (pendingImg) {
        displayUserText = `${typedText || "Analise esta imagem:"}\n🖼️ ${pendingImg.name || "foto.jpg"}`;
    }

    const imageToSend = pendingImg
        ? { mimeType: pendingImg.mimeType, data: pendingImg.data }
        : null;

    displayMessage("user", displayUserText);
    addMessageToConversation(currentConversationId, { role: "user", content: finalUserMessage });

    const convData = getConversationById(currentConversationId);
    const historySlice = (convData?.messages || [])
        .filter(m => !m.isError)
        .slice(0, -1);

    if (messageInput) {
        messageInput.value = "";
        autoResizeTextarea();
    }
    clearPendingAttachment();
    window.NEXUS_CAMERA?.clearPendingImage();

    await executeStreamingTurn(finalUserMessage, historySlice, imageToSend);
}

// Apaga a última resposta da IA e reenvia a última pergunta do usuário para gerar uma nova resposta
async function regenerateLastResponse() {
    if (isProcessing || !currentConversationId) return;

    const conv = getConversationById(currentConversationId);
    if (!conv || !Array.isArray(conv.messages) || conv.messages.length === 0) return;

    const lastUserIndex = [...conv.messages].map(m => m.role).lastIndexOf("user");
    if (lastUserIndex === -1) return;

    const lastUserMessage = conv.messages[lastUserIndex].content;
    const historyBefore = conv.messages.slice(0, lastUserIndex).filter(m => !m.isError);
    const trimmedMessages = conv.messages.slice(0, lastUserIndex + 1);
    updateConversation(currentConversationId, { messages: trimmedMessages });

    if (chatMessages) {
        chatMessages.innerHTML = "";
        trimmedMessages.forEach(m => {
            displayMessage(m.role, m.content, Boolean(m.isError), m.meta || null);
        });
    }

    await executeStreamingTurn(lastUserMessage, historyBefore, null);
}

// Marca ou desmarca a conversa atual como favorita
favoriteChatButton?.addEventListener("click", () => {
    if (!currentConversationId) return;
    const updated = toggleFavoriteConversation(currentConversationId);
    syncFavoriteButton();
    renderHistory();
    showToast(updated?.favorite ? "Conversa favoritada!" : "Removida dos favoritos.");
});

// Exporta e baixa toda a conversa atual como um arquivo Markdown (.md)
downloadChatButton?.addEventListener("click", () => {
    const conv = currentConversationId ? getConversationById(currentConversationId) : null;
    if (!conv || !conv.messages.length) {
        showToast("Não há mensagens nesta conversa para baixar.", "error");
        return;
    }

    const formatted =
        `# ${conv.title || "Conversa NEXUS"}\n\n` +
        conv.messages
            .map(m => `### ${m.role === "user" ? "Você" : "NEXUS"}\n\n${m.content}\n`)
            .join("\n---\n\n");

    const blob = new Blob([formatted], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(conv.title || "conversa-nexus").replace(/[^\w-]+/g, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Conversa exportada em Markdown!", "success");
});

// Envia a mensagem ao clicar no botão ou pressionar Enter (Shift+Enter pula linha)
sendButton?.addEventListener("click", sendMessage);

messageInput?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
    }
});

// Carrega uma conversa salva do histórico lateral na tela do chat
function loadConversation(id) {
    const conversation = getConversationById(id);
    if (!conversation) return;

    const targetTool = conversation.toolId || "chat";
    navigateTo(targetTool, { switchConversation: false });
    currentConversationId = id;

    if (chatMessages) {
        chatMessages.innerHTML = "";
        conversation.messages.forEach(message => {
            displayMessage(message.role, message.content, Boolean(message.isError), message.meta || null);
        });
    }

    renderHistory();
    syncFavoriteButton();
}