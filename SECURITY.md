# Política de Segurança e Privacidade

## Escopo de Segurança

A **Calculadora de CRG e Integralização — UFPA** foi projetada para rodar localmente (`127.0.0.1`) de forma 100% offline, garantindo que documentos acadêmicos (PDFs do SIGAA) nunca saiam da máquina do usuário.

Consideramos vulnerabilidades relevantes de segurança ou privacidade:
- Qualquer comportamento que exponha o servidor local para fora de `127.0.0.1` por padrão;
- Qualquer requisição externa não solicitada (vazamento de telemetria ou dados do histórico);
- Vulnerabilidades de *Path Traversal*, *XSS* ao renderizar nomes de disciplinas importados de PDF/JSON ou falhas críticas nas dependências listadas em `requirements.txt`;
- Exposição acidental de dados pessoais reais no histórico do repositório.

## Como Reportar uma Vulnerabilidade

Por favor, **não abra uma Issue pública** para relatar falhas de segurança ou exposição de dados sensíveis.

Utilize o recurso privado **Report a vulnerability** na aba **Security → Advisories** deste repositório no GitHub (GitHub Private Vulnerability Reporting) para notificar diretamente o mantenedor (`@lucasamsc`).

Responderemos o mais breve possível com a análise e correção.
