# Guia de Contribuição

Obrigado pelo interesse em contribuir com a **Calculadora de CRG e Integralização — UFPA**!

## Regras Fundamentais

1. **Proteção de Dados Pessoais (LGPD)**:
   - **Jamais** inclua PDFs ou JSONs contendo históricos reais de estudantes (nomes, matrículas, filiação, endereços ou códigos de verificação do SIGAA) em commits, Issues ou Pull Requests.
   - Use apenas dados fictícios como em [`examples/historico-exemplo.json`](./examples/historico-exemplo.json). O nosso pipeline de CI bloqueará automaticamente qualquer PR que viole essa regra.

2. **Conformidade com a Licença GNU GPL v3.0**:
   - Ao enviar um Pull Request, você concorda que sua contribuição será licenciada sob os termos da **GNU General Public License v3.0 (`GPL-3.0-only`)**.
   - Todos os novos arquivos de código devem incluir o identificador `SPDX-License-Identifier: GPL-3.0-only` no cabeçalho.
   - Os arquivos [`LICENSE`](./LICENSE) e [`NOTICE`](./NOTICE) não devem ser removidos ou alterados.

3. **Arquitetura 100% Offline**:
   - Não adicione dependências de CDNs externas (fontes remotas, scripts online ou APIs externas) na interface HTML/CSS/JS. A aplicação deve funcionar sem conexão com a internet.

## Fluxo para Enviar um Pull Request

1. Faça um *Fork* deste repositório e crie uma branch descritiva:
   ```bash
   git checkout -b feat/minha-melhoria
   ```
2. Instale as dependências e faça suas alterações:
   ```bash
   pip install -r requirements.txt
   ```
3. Execute os testes locais antes de comitar:
   ```bash
   python -m unittest discover -s tests -v
   node --check script.js
   ```
4. Abra um Pull Request para a branch `main` preenchendo o checklist obrigatório.
