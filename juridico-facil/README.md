# Jurídico Fácil

Sistema de gestão para escritórios de advocacia, em forma de **aplicativo instalável** (PWA). Funciona no iPhone, no Android e no computador, a partir do mesmo endereço.

## O que ele faz

| Área | Como funciona |
|---|---|
| **Publicações (DJEN)** | Busca as comunicações no Diário de Justiça Eletrônico Nacional pela OAB de cada advogado cadastrado. A busca roda sozinha **na primeira entrada da equipe no dia** e sempre que alguém toca em “Buscar publicações”. Cada publicação tem **situação** (nova, em análise, prazo lançado, sem providência, arquivada) e **responsável**, e é vinculada ao processo de mesmo número. |
| **Prazos** | Ao lançar um prazo, o sistema **sugere a data final** e mostra a conta passo a passo: publicação no 1º dia útil após a disponibilização, início no dia útil seguinte, dias úteis ou corridos, prazo em dobro, feriados nacionais (inclusive Carnaval, Sexta-feira Santa e Corpus Christi), feriados cadastrados pelo escritório e recesso de 20/12 a 20/01. O advogado **confere e confirma**; prazos não conferidos ficam em “A conferir”. Se a data mudar depois, volta para conferência. |
| **Agenda** | Prazos, audiências, perícias, tarefas e compromissos ligados ao processo, com visão de mês, pendentes e por pessoa. **Lembrete por e-mail** ao responsável com a antecedência escolhida. |
| **Processos e contatos** | Pasta do processo com dados, partes, agenda, publicações, documentos anexados e **consulta pública no DataJud (CNJ)**, que preenche tribunal, classe, assunto e mostra as movimentações. |
| **Modelos do Word** | Procuração, contrato de honorários e declaração de hipossuficiência prontos. Gera o `.docx` **já preenchido** com os dados do cliente, do processo e do escritório, com valores e percentuais **por extenso**. O escritório pode enviar os próprios modelos com marcadores como `{cliente_nome}` e `{valor_extenso}` (lista completa na tela). |
| **Equipe e segurança** | Papéis: **Chefe** (vê tudo, administra equipe, feriados e auditoria), **Advogado(a)** e **Equipe**. Cada pessoa vê no **Início** o que é dela: publicações, prazos a conferir, atrasados e próximos 15 dias. O chefe vê o quadro da equipe. Processos **confidenciais** só aparecem para o chefe, o responsável e quem for autorizado, e isso vale também para as publicações, os prazos e os documentos deles. A **Auditoria** registra quem fez o quê: logins, alterações, conferências, downloads e documentos gerados. |

## Rodar localmente

Requer Node.js 22.13 ou mais recente (usa o SQLite embutido no Node).

```bash
cd juridico-facil
npm install
npm start          # http://localhost:8080
```

No primeiro acesso, o app pede os dados do escritório e cria o usuário **chefe**. Depois, em **Equipe**, cadastre os advogados com o **número e a UF da OAB** para receberem as publicações.

## Publicar (HTTPS)

O banco de dados é um arquivo SQLite (`DB_PATH`, padrão `data/juridico.db`). **Use hospedagem com disco persistente** e faça cópias de segurança desse arquivo.

- **Docker (qualquer VPS, Fly.io, Railway):** `docker build -t juridico-facil . && docker run -p 8080:8080 -v jf-dados:/data juridico-facil`. O HTTPS fica a cargo do proxy da hospedagem.
- **Render.com:** *New → Blueprint* com o caminho `juridico-facil/render.yaml`. Inclui um disco persistente, que exige plano pago. No plano grátis os dados se perdem a cada reinício.

### Variáveis de ambiente

| Variável | Uso |
|---|---|
| `PORT` | Porta HTTP (padrão 8080) |
| `DB_PATH` | Caminho do banco SQLite |
| `NODE_ENV=production` | Cookie de sessão com `Secure` (exige HTTPS) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SECURE` | Envio dos lembretes por e-mail. Sem SMTP, os lembretes ficam registrados em **Escritório**. |
| `DATAJUD_API_KEY` | Chave pública do DataJud. Já vem com a chave divulgada pelo CNJ; troque se o CNJ mudar. |
| `DJEN_URL`, `DATAJUD_URL` | Endereços das APIs (só para testes) |

## Instalar como aplicativo

- **iPhone:** abra o endereço no Safari → Compartilhar → **Adicionar à Tela de Início**.
- **Android/Chrome:** menu → **Instalar app**.
- **Computador (Chrome/Edge):** ícone de instalar na barra de endereço.

Por segurança, os dados do escritório nunca ficam guardados no cache do aparelho. Só a interface do app fica em cache.

## Testes

```bash
npm test                 # regras de prazo, extenso, DJEN/DataJud simulados, permissões, modelos, lembretes, auditoria
node tests/e2e.mjs       # navegador real (Playwright/Chromium) com DJEN e DataJud simulados
```

## Observações importantes

- A data final é uma **sugestão** para conferência. Feriados estaduais e municipais, suspensões de expediente do tribunal e regras específicas (Juizados, processo penal, prazos materiais) precisam ser cadastrados ou conferidos pelo advogado.
- As consultas usam as APIs públicas do CNJ: a de **comunicações processuais do DJEN** (`comunicaapi.pje.jus.br`) e a **API Pública do DataJud**. Processos em segredo de justiça podem não aparecer.

## Estrutura

```
server/   index.js (inicialização) · app.js (rotas) · db.js (SQLite) · auth.js (sessões, papéis, confidencialidade, auditoria)
          prazos.js (contagem e feriados) · djen.js · datajud.js · documentos.js (modelos .docx) · email.js (lembretes) · extenso.js
public/   app PWA sem dependências externas (index.html, app.js, app.css, sw.js, manifest, ícones)
tests/    testes automáticos
```
