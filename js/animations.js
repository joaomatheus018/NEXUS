// Spotlight radial nos painéis interativos
const interactivePanels = document.querySelectorAll(".nexus-panel");
const aiCore = document.querySelector(".ai-core-container");

interactivePanels.forEach(panel => {
    panel.addEventListener("mousemove", event => {
        const rect = panel.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        panel.style.setProperty("--mouse-x", `${x}px`);
        panel.style.setProperty("--mouse-y", `${y}px`);
    });
});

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
(function initNeuralCanvas() {
    const canvas = document.getElementById("neuralCanvas");
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = canvas.getContext("2d");
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const mouse = { x: -999, y: -999 };
    const particleCount = Math.min(54, Math.floor((width * height) / 28000));
    const particles = [];

    for (let i = 0; i < particleCount; i++) {
        particles.push({
            x: Math.random() * width,
            y: Math.random() * height,
            vx: (Math.random() - 0.5) * 0.35,
            vy: (Math.random() - 0.5) * 0.35,
            r: Math.random() * 1.6 + 0.8
        });
    }

    window.addEventListener("resize", () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
    });

    window.addEventListener("mousemove", e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
    });

    function animate() {
        ctx.clearRect(0, 0, width, height);

        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            p.x += p.vx;
            p.y += p.vy;

            if (p.x < 0 || p.x > width) p.vx *= -1;
            if (p.y < 0 || p.y > height) p.vy *= -1;

            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(56, 246, 255, 0.55)";
            ctx.fill();

            // Conexões entre partículas próximas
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

            // Conexão sutil com o cursor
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