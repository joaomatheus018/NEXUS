# NEXUS — Central de Inteligência Artificial

A **NEXUS** é uma aplicação web com interface futurista que reúne ferramentas de inteligência artificial em um único ambiente. O projeto está em desenvolvimento e, nesta versão, as respostas são demonstrativas.

## Funcionalidades

- Dashboard com estatísticas e acesso às ferramentas.
- Chat com histórico de conversas salvo no navegador.
- Assistente de código demonstrativo.
- Resumidor de textos simples.
- Gerador de ideias.
- Terminal demonstrativo, sem executar comandos do sistema.
- Leitura de arquivos `.txt`, `.md`, `.csv` e `.json`.
- Reconhecimento de voz, quando suportado pelo navegador.
- Interface responsiva com menu lateral e efeitos visuais.

## Tecnologias

- HTML5
- CSS3
- JavaScript
- Lucide para ícones
- `localStorage` para salvar o histórico no navegador
- Web Speech API para reconhecimento de voz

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
│   ├── dashboard.js
│   ├── main.js
│   └── sidebar.js
├── index.html
├── style.css
└── README.md
```

## Como executar

1. Baixe ou clone o projeto.
2. Abra a pasta no Visual Studio Code.
3. Execute o arquivo `index.html` usando uma extensão como **Live Server**.

## Observações

- O histórico fica salvo no navegador utilizado e não é sincronizado entre dispositivos.
- As ferramentas de IA ainda utilizam respostas demonstrativas; não há integração com uma API de IA nesta versão.
- O reconhecimento de voz depende do suporte e das permissões do navegador.
- O terminal é apenas visual e não executa comandos do sistema operacional.

## Objetivo

O projeto tem como objetivo desenvolver uma central web interativa, com ferramentas organizadas em uma interface moderna, servindo como base para futuras melhorias e integração com serviços de IA.