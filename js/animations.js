// Spotlight radial nos painéis interativos
// Seleciona todos os cartões/painéis com a classe .nexus-panel e o elemento do núcleo central no Dashboard
const interactivePanels = document.querySelectorAll(".nexus-panel");
const aiCore = document.querySelector(".ai-core-container");

// Para cada painel, atualiza as variáveis CSS --mouse-x e --mouse-y conforme o ponteiro se move,
// criando o efeito de brilho radial que segue o cursor
interactivePanels.forEach(panel => {
    panel.addEventListener("mousemove", event => {
        const rect = panel.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        panel.style.setProperty("--mouse-x", `${x}px`);
        panel.style.setProperty("--mouse-y", `${y}px`);
    });
});

// Adiciona aumento de brilho e leve zoom quando o utilizador passa o rato sobre o núcleo da IA
if (aiCore) {
    aiCore.addEventListener("mouseenter", () => {
        aiCore.style.filter = "brightness(1.24)";
        aiCore.style.transform = "scale(1.04)";
    });

    aiCore.addEventListener("mouseleave", () => {
        aiCore.style.filter = "";
        aiCore.style.transform = "";
    });
}

// Rede neural leve e interativa no fundo (respeita prefers-reduced-motion)
// Função autoexecutável (IIFE) que desenha partículas animadas conectadas no <canvas id="neuralCanvas">
(function initNeuralCanvas() {
    const canvas = document.getElementById("neuralCanvas");
    if (!canvas) return;
    // Desativa a animação se o sistema operativo do utilizador tiver redução de movimento ativada
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = canvas.getContext("2d");
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    // Guarda as coordenadas atuais do cursor para ligar partículas próximas a ele
    const mouse = { x: -999, y: -999 };
    // Calcula uma quantidade proporcional ao tamanho do ecrã (máximo de 54 partículas para não pesar na CPU)
    const particleCount = Math.min(54, Math.floor((width * height) / 28000));
    const particles = [];

    // Cria as partículas iniciais em posições e velocidades aleatórias
    for (let i = 0; i < particleCount; i++) {
        particles.push({
            x: Math.random() * width,
            y: Math.random() * height,
            vx: (Math.random() - 0.5) * 0.35,
            vy: (Math.random() - 0.5) * 0.35,
            r: Math.random() * 1.6 + 0.8
        });
    }

    // Reajusta o tamanho do canvas sempre que a janela do navegador for redimensionada
    window.addEventListener("resize", () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
    });

    // Atualiza a posição do rato em tempo real
    window.addEventListener("mousemove", e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
    });

    // Ciclo principal de animação a 60 FPS (requestAnimationFrame)
    function animate() {
        ctx.clearRect(0, 0, width, height);

        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            p.x += p.vx;
            p.y += p.vy;

            // Faz a partícula ricochetear suavemente ao atingir as bordas do ecrã
            if (p.x < 0 || p.x > width) p.vx *= -1;
            if (p.y < 0 || p.y > height) p.vy *= -1;

            // Desenha o ponto luminoso da partícula
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(56, 246, 255, 0.55)";
            ctx.fill();

            // Conexões entre partículas próximas (efeito de sinapse neural)
            for (let j = i + 1; j < particles.length; j++) {
                const p2 = particles[j];
                const dist = Math.hypot(p.x - p2.x, p.y - p2.y);
                if (dist < 135) {
                    ctx.beginPath();
                    ctx.moveTo(p.x, p.y);
                    ctx.lineTo(p2.x, p2.y);
                    ctx.strokeStyle = `rgba(34, 211, 238, ${(1 - dist / 135) * 0.16})`;
                    ctx.lineWidth = 0.8;
                    ctx.stroke();
                }
            }

            // Conexão sutil roxa com o cursor quando está perto de uma partícula
            const mouseDist = Math.hypot(p.x - mouse.x, p.y - mouse.y);
            if (mouseDist < 150) {
                ctx.beginPath();
                ctx.moveTo(p.x, p.y);
                ctx.lineTo(mouse.x, mouse.y);
                ctx.strokeStyle = `rgba(168, 85, 247, ${(1 - mouseDist / 150) * 0.28})`;
                ctx.lineWidth = 0.9;
                ctx.stroke();
            }
        }

        requestAnimationFrame(animate);
    }

    animate();
})();