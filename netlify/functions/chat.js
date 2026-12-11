export async function handler(event) {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS"
      },
      body: ""
    };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: "Método não permitido" })
    };
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const { message, history = [], toolId = "chat", aiMode = "balanced", image = null } = body;

    if (!message && !image) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Mensagem ou imagem obrigatória" })
      };
    }

    // Exemplo usando Gemini API com chave em variável de ambiente do Netlify
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        statusCode: 500,
        body: JSON.stringify({ error: "GEMINI_API_KEY não configurada no Netlify" })
      };
    }

    const contents = [
      ...history
        .filter((m) => m && m.content)
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: String(m.content) }]
        })),
      {
        role: "user",
        parts: [
          ...(image && image.data && image.mimeType
            ? [{ inlineData: { mimeType: image.mimeType, data: image.data } }]
            : []),
          { text: String(message || "Analise esta imagem.") }
        ]
      }
    ];

    const model = aiMode === "fast" ? "gemini-2.5-flash-lite" : "gemini-2.5-flash";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: `Você é a NEXUS, assistente em português. Ferramenta ativa: ${toolId}.` }]
        },
        contents
      })
    });

    const data = await resp.json();
    if (!resp.ok) {
      return {
        statusCode: resp.status,
        body: JSON.stringify({ error: data?.error?.message || "Erro na API da IA" })
      };
    }

    const text =
      data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") ||
      "Sem resposta da IA.";

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*"
      },
      body: JSON.stringify({
        text,
        model,
        provider: "Google Gemini"
      })
    };
  } catch (err) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message || "Erro interno na função" })
    };
  }
}