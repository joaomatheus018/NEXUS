// =========================================
// MÓDULO DE FOTO, GALERIA E CÂMERA NO CHAT
// =========================================

// Elementos da área de prévia e controles de foto/câmera no chat
const imagePreviewBox = document.getElementById("imagePreviewBox");
const imagePreviewThumb = document.getElementById("imagePreviewThumb");
const removeImageBtn = document.getElementById("removeImageBtn");
const uploadImageBtn = document.getElementById("uploadImageBtn");
const imageFileInput = document.getElementById("imageFileInput");
const takePhotoBtn = document.getElementById("takePhotoBtn");
const cameraInput = document.getElementById("cameraInput");

// Elementos do modal de câmera ao vivo para tirar foto no computador
const cameraModal = document.getElementById("cameraModal");
const cameraVideo = document.getElementById("cameraVideo");
const closeCameraBtn = document.getElementById("closeCameraBtn");
const cancelCameraBtn = document.getElementById("cancelCameraBtn");
const capturePhotoBtn = document.getElementById("capturePhotoBtn");

// Guarda a imagem pronta para ser enviada junto com a mensagem do chat
let pendingImage = null;
// Guarda o stream ativo da webcam quando o modal está aberto no desktop
let photoModalStream = null;

// Converte uma imagem para JPEG redimensionado e salva em pendingImage
function processImageFile(file) {
    if (!file || !file.type.startsWith("image/")) {
        showToast("Selecione um arquivo de imagem válido.", "error");
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        const img = new Image();
        img.onload = () => {
            // Limita o tamanho máximo a 1280px no maior lado para envio rápido e estável à IA
            const maxSide = 1280;
            let width = img.width;
            let height = img.height;

            if (width > maxSide || height > maxSide) {
                const ratio = Math.min(maxSide / width, maxSide / height);
                width = Math.round(width * ratio);
                height = Math.round(height * ratio);
            }

            // Desenha a imagem redimensionada num canvas oculto e exporta em JPEG (qualidade 85%)
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, width, height);

            const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
            pendingImage = {
                mimeType: "image/jpeg",
                data: dataUrl.split(",")[1], // Extrai apenas a string Base64 pura
                dataUrl, // Guarda o Data URL completo para exibir no chat
                name: file.name || "foto.jpg"
            };

            // Mostra a miniatura acima da caixa de texto
            if (imagePreviewThumb) imagePreviewThumb.src = dataUrl;
            imagePreviewBox?.classList.remove("hidden");
            messageInput?.focus();
        };
        img.src = reader.result;
    };
    reader.readAsDataURL(file);
}

// Limpa a foto anexada após enviar ou ao clicar no "X"
function clearPendingImage() {
    pendingImage = null;
    if (imagePreviewThumb) imagePreviewThumb.src = "";
    imagePreviewBox?.classList.add("hidden");
    if (imageFileInput) imageFileInput.value = "";
    if (cameraInput) cameraInput.value = "";
}

// Retorna a foto atual e permite que chat.js a leia com segurança
function getPendingImage() {
    return pendingImage;
}

// Fecha o modal da câmera e libera a webcam para apagar a luz da câmara
function closeCameraModal() {
    if (photoModalStream) {
        photoModalStream.getTracks().forEach(track => track.stop());
        photoModalStream = null;
    }
    if (cameraVideo) cameraVideo.srcObject = null;
    cameraModal?.classList.add("hidden");
}

// Abre a câmera do aparelho (usa input nativo no mobile ou getUserMedia no desktop)
async function openCameraForPhoto() {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    // No telemóvel, aciona diretamente a câmara nativa traseira do sistema operativo
    if (isMobile && cameraInput) {
        cameraInput.click();
        return;
    }

    // Se o navegador não suportar getUserMedia, recorre ao seletor de ficheiros
    if (!navigator.mediaDevices?.getUserMedia || !cameraModal || !cameraVideo) {
        cameraInput?.click();
        return;
    }

    try {
        photoModalStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
            audio: false
        });
        cameraVideo.srcObject = photoModalStream;
        cameraModal.classList.remove("hidden");
        if (window.lucide) lucide.createIcons();
    } catch (error) {
        console.error("Erro ao abrir câmera:", error);
        cameraInput?.click();
    }
}

// Captura o quadro atual do modal de câmera e anexa ao chat
capturePhotoBtn?.addEventListener("click", () => {
    if (!cameraVideo || !cameraVideo.videoWidth) return;

    const canvas = document.createElement("canvas");
    canvas.width = cameraVideo.videoWidth;
    canvas.height = cameraVideo.videoHeight;
    canvas.getContext("2d").drawImage(cameraVideo, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    pendingImage = {
        mimeType: "image/jpeg",
        data: dataUrl.split(",")[1],
        dataUrl,
        name: "captura-camera.jpg"
    };

    if (imagePreviewThumb) imagePreviewThumb.src = dataUrl;
    imagePreviewBox?.classList.remove("hidden");
    closeCameraModal();
    messageInput?.focus();
    showToast("Foto capturada! Pergunte o que quiser sobre ela.", "success");
});

// Eventos dos botões de imagem, câmera e colagem (Ctrl+V)
removeImageBtn?.addEventListener("click", clearPendingImage);
uploadImageBtn?.addEventListener("click", () => imageFileInput?.click());
takePhotoBtn?.addEventListener("click", openCameraForPhoto);

imageFileInput?.addEventListener("change", () => {
    const file = imageFileInput.files?.[0];
    if (file) processImageFile(file);
});

cameraInput?.addEventListener("change", () => {
    const file = cameraInput.files?.[0];
    if (file) processImageFile(file);
});

closeCameraBtn?.addEventListener("click", closeCameraModal);
cancelCameraBtn?.addEventListener("click", closeCameraModal);

// Permite colar imagens/prints diretamente com Ctrl+V no campo de mensagem
messageInput?.addEventListener("paste", event => {
    const items = event.clipboardData?.items || [];
    for (const item of items) {
        if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) {
                processImageFile(file);
                showToast("Imagem colada! Digite sua pergunta e envie.", "success");
            }
            break;
        }
    }
});

// Expõe funções usadas por chat.js e commands.js no escopo global
window.NEXUS_CAMERA = {
    processImageFile,
    clearPendingImage,
    getPendingImage,
    openCameraForPhoto,
    closeCameraModal
};