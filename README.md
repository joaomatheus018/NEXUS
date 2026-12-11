# NEXUS — Central de Inteligência Artificial

A **NEXUS** é uma aplicação web com interface responsiva que reúne ferramentas de inteligência artificial, análise de imagens, câmera ao vivo, módulos especializados e histórico local em um único ambiente.

## Funcionalidades

- **Dashboard** com estatísticas, atalho rápido e acesso aos módulos.
- **Chat IA** com suporte a modos (`Equilibrado`, `Preciso`, `Criativo`, `Turbo`), streaming de respostas, pesquisa em tempo real via Google Search (no Gemini), análise de fotos (anexo, câmera ou `Ctrl+V`), leitura/exportação em `.md` e ações de copiar, ouvir e regenerar.
- **Câmera Ao Vivo** com captura de vídeo, troca de câmera, perguntas por voz ou texto e resposta falada.
- **Módulos especializados**: Assistente de código, Resumir textos, Gerador de ideias, Terminal, Meus arquivos e Câmera Ao Vivo.
- **Renderização rica**: destaque de sintaxe com Highlight.js e fórmulas matemáticas com KaTeX.
- **Histórico e preferências** salvos localmente no navegador via `localStorage`, além de reconhecimento de voz quando suportado.

## Tecnologias

- HTML5, CSS3 e JavaScript (Vanilla JS)
- Node.js e Express (`server/server.js`) com `dotenv` e `openai`
- Lucide Icons, Highlight.js e KaTeX
- `localStorage` e Web Speech API / `speechSynthesis`

## Estrutura do projeto

```text
NEXUS/
├── ai/
│   ├── ai.js
│   ├── chat.js
│   ├── commands.js
│   ├── history.js
│   └── tools.js
├── assets/
│   ├── icons/
│   └── images/
├── js/
│   ├── animations.js
│   ├── camera.js
│   ├── dashboard.js
│   ├── live.js
│   ├── main.js
│   └── sidebar.js
├── netlify/
│   └── functions/
│       ├── chat.js
│       └── firebase.js
├── node_modules/
├── server/
│   └── server.js
├── .env
├── .gitignore
├── index.html
├── netlify.toml
├── package.json
├── package-lock.json
├── README.md
└── style.css