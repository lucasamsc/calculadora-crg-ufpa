# Calculadora de CRG e Integralização — UFPA

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](./LICENSE)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-3776AB.svg)](https://www.python.org/)
[![Modo Offline](https://img.shields.io/badge/Privacidade-100%25%20Offline-10b981.svg)](#privacidade-e-segurança-100-offline)

Aplicação web local e **100% offline** para estudantes da **Universidade Federal do Pará (UFPA)** calcularem com precisão oficial o **Coeficiente de Rendimento Geral (CRG)**, o **Coeficiente de Rendimento por Período Letivo (CRPL)** e a **Integralização Curricular (Atual e Futura)** — com leitura automática do PDF do Histórico Acadêmico emitido pelo **SIGAA** e simulador de notas para os próximos semestres.

---

## Principais Funcionalidades

- **Importação Direta do PDF do SIGAA (Offline)**: Faz a leitura local da tabela *Componentes Curriculares Cursados/Cursando*, do quadro *Carga Horária Integralizada/Pendente* e da seção *Equivalências:* sem enviar nenhum arquivo para a internet.
- **Fidelidade às Regras Oficiais da UFPA (IN nº 02/2008 — PROEG)**:
  - Conversão exata de conceitos (`EXC = 10,0`, `BOM = 7,5`, `REG = 5,0`, `INS = 2,5`, `SA/SF = 0,0`).
  - Mapeamento completo dos 7 símbolos do histórico SIGAA (`vazio`, `*`, `e`, `&`, `#`, `@`, `§`).
  - **Atividades de Extensão e Complementares (`@`)**: contabilizadas na integralização sem distorcer o CRG.
  - **Estágio Supervisionado e TCC (`@`)**: contabilizados tanto no CRG quanto na integralização.
  - **Equivalências (`e` / `&`)**: utiliza a CH real cursada no CRG e a CH equivalente da matriz curricular na integralização.
  - **Componentes Eletivos (`#`)**: contabilizados no CRG e sinalizados separadamente sem inflar a CH optativa integralizada.
  - **Reprovação por Falta com Conceito (`REG`/`BOM`/`EXC` com Freq < 75%)**: mantém o peso no CRG sem somar horas na integralização.
  - **Períodos Intensivos Ímpares (`AAAA.1` e `AAAA.3`)**: agrupados automaticamente no CRPL do semestre regular seguinte (`AAAA.2` e `AAAA.4`).
- **Raio-X ao Vivo + Guia Didático Integrado**: Mostra em tempo real a soma de pontos (`Nota × CH`) e a divisão exata do seu CRG, além de uma aba explicativa em linguagem simples com exemplo passo a passo.
- **Simulador de Semestres Futuros**: Altere disciplinas `Cursando / Futura` ou adicione matérias manualmente para simular sua nota final e sua projeção de formatura.

---

## Como Instalar e Executar

### Pré-requisitos
- **Python 3.10 ou superior** instalado na máquina.

### 1. Clone o repositório e instale a dependência de leitura de PDF
```bash
git clone https://github.com/lucasamsc/calculadora-crg.git
cd calculadora-crg
pip install -r requirements.txt
```

### 2. Inicie a calculadora
- **No Windows (1 clique)**: dê um duplo clique em **`iniciar.bat`**.
- **Em qualquer sistema (Windows / Linux / macOS)**:
  ```bash
  python app.py
  ```
O navegador abrirá automaticamente em `http://127.0.0.1:8000`. Basta clicar em **Importar PDF** e selecionar o histórico emitido pelo SIGAA!

### Uso opcional via Linha de Comando (CLI)
Você também pode converter um PDF do SIGAA para JSON diretamente pelo terminal:
```bash
python parser_historico.py caminho/para/seu_historico.pdf -o privado/meu_historico.json
```

---

## Formato de Importação JSON

A interface também aceita importação via arquivo `.json` (veja um modelo completo e anonimizado em [`examples/historico-exemplo.json`](./examples/historico-exemplo.json)):

```json
{
  "curso_config": {
    "obrig_ch": 3360,
    "opt_ch": 240
  },
  "disciplinas": [
    {
      "ano_periodo": "2024.2",
      "codigo": "EX01001",
      "disciplina": "CALCULO I",
      "carga_horaria": 60,
      "conceito": "BOM",
      "tipo_disciplina": "obrigatoria"
    }
  ]
}
```

---

## Privacidade e Segurança (100% Offline)

- O servidor `app.py` escuta **exclusivamente em `127.0.0.1` (localhost)**.
- O PDF enviado é lido apenas em memória RAM (`io.BytesIO`), sem salvar cópias em disco nem fazer requisições externas.
- Caso deseje guardar seus próprios históricos localmente na pasta do projeto, utilize a pasta `privado/` (já bloqueada no `.gitignore` e protegida por scanner automatizado no CI).

---

## Executando os Testes

```bash
python -m unittest discover -s tests -v
node --check script.js
```

---

## Como Contribuir

Contribuições são muito bem-vindas! Leia o guia [`CONTRIBUTING.md`](./CONTRIBUTING.md) antes de abrir uma Issue ou Pull Request.

---

## Licença e Direitos Autorais

Copyright (C) 2026 **Lucas Samuel Santiago Camelo** ([@lucasamsc](https://github.com/lucasamsc)).

Este projeto é software livre licenciado sob a **GNU General Public License v3.0 (`GPL-3.0-only`)** — consulte os arquivos [`LICENSE`](./LICENSE) e [`NOTICE`](./NOTICE) para mais detalhes.

Em resumo, sob a **GPL-3.0**:
- Você pode usar, estudar, compartilhar e modificar este software livremente;
- Qualquer redistribuição ou projeto derivado **deve manter os créditos de autoria original** e **permanecer de código aberto sob a mesma licença GNU GPL v3.0** (não é permitido fechar o código em versões proprietárias).

> *Nota: Este é um projeto acadêmico independente de código aberto e não possui vínculo institucional oficial com o CTIC ou a administração da UFPA.*
