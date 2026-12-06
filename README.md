# PRESIDENTE — jogo de cartas (PWA)

Jogo de cartas Presidente para celular, feito para o iPhone (vertical e horizontal), instalável na Tela de Início, com modo solo offline contra o computador e salas privadas com amigos.

- **Solo**: 3 a 6 participantes, dificuldades Fácil/Normal/Difícil, 1/3/5/10 rodadas ou partida contínua, regras opcionais (Revolução e Quadra limpa), salvamento automático e estatísticas. Funciona offline depois do primeiro carregamento.
- **Com amigos**: salas privadas por código/link (WhatsApp), até 6 lugares; as vagas livres são preenchidas por computadores. O servidor distribui as cartas, valida as jogadas e controla os turnos, e cada aparelho recebe apenas a própria mão.
- Sem anúncios e sem dependências externas no app (sem fontes, bibliotecas ou imagens de terceiros).

## Rodar localmente

```bash
npm install
npm start            # http://localhost:8080 (app + servidor de salas)
```

Para testar no iPhone pela rede local, abra `http://IP-DO-COMPUTADOR:8080`. O modo offline e a instalação completa exigem **HTTPS** (o Safari só ativa o service worker em HTTPS ou em `localhost`).

## Publicar com HTTPS

### Opção A: solo + multiplayer (recomendada)
O servidor Node serve o app e as salas no mesmo endereço.

- **Render.com**: crie um *Blueprint* apontando para este repositório (o `render.yaml` já está pronto). O plano gratuito hiberna depois de um tempo sem uso. A primeira conexão pode levar cerca de 30 s, e uma hibernação encerra as salas abertas.
- **Fly.io / Railway / qualquer VPS**: use o `Dockerfile` (`PORT` configurável). O proxy da hospedagem fornece o HTTPS; o WebSocket fica em `/ws`.

### Opção B: só o modo solo (estático)
A pasta `public/` funciona em qualquer hospedagem estática com HTTPS (GitHub Pages, Netlify, Cloudflare Pages).

- **GitHub Pages**: o workflow `.github/workflows/pages.yml` publica `public/` a cada push na `main`. Antes, ative o Pages uma vez em *Settings → Pages → Source: GitHub Actions*.
- Num site estático, “Jogar com amigos” mostra que o servidor de salas não está disponível; não há simulação. Para ativar as salas com o app no Pages e o servidor em outro lugar, coloque o endereço do servidor em `public/js/config.js` (`MP_SERVER = 'https://seu-servidor'`).

## Instalar no iPhone
1. Abra o endereço HTTPS no **Safari**.
2. Toque em **Compartilhar** (quadrado com seta).
3. Toque em **Adicionar à Tela de Início** → **Adicionar**.

O ícone abre o jogo como app independente, em tela inteira e sem as barras do Safari. O jogo não força orientação e segue o bloqueio de rotação do aparelho.

## Regras implementadas
- Baralho de 52 cartas sem curingas, distribuído inteiro (diferença máxima de 1 carta entre as mãos).
- Força: 3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A < **2**.
- Jogadas: carta, par, trinca ou quadra do mesmo valor (sem sequências). Para superar: mesma quantidade e valor maior.
- Passar é sempre permitido quando há cartas na mesa. Quem passa fica fora até a mesa ser limpa. Quando todos os outros jogadores ativos passam, a mesa é limpa e quem fez o último descarte começa; se esse jogador já terminou, começa o próximo que ainda tem cartas.
- 1ª rodada: quem tem o 3♣ começa e precisa incluí-lo. Nas rodadas seguintes, o último colocado começa depois das trocas.
- Classificação (4 jogadores): Presidente, Vice-Presidente, Vice-Último, Último Colocado. Com 5 ou 6, as posições do meio são “Cidadão”. Com 3: Presidente, Cidadão, Último.
- Trocas simultâneas (feitas a partir das mãos anteriores à troca): Último → 2 melhores ao Presidente, que escolhe 2 para devolver; Vice-Último → a melhor ao Vice, que escolhe 1 para devolver (a partir de 4 jogadores). Com 3 jogadores, só a troca Presidente ↔ Último.
- Opcionais e independentes: **Revolução** (uma quadra inverte a força; outra quadra restaura; a ordem volta ao normal a cada rodada) e **Quadra limpa** (uma quadra encerra a sequência e quem a jogou recomeça).

### Pontuação e desempate
Em cada rodada, o 1º recebe N−1 pontos, o 2º N−2… e o último 0 (N = participantes). Vence quem somar mais pontos ao fim das rodadas. Desempate: (1) mais vezes como Presidente; (2) melhor posição na última rodada. Na partida contínua, “Encerrar partida” (ao fim de uma rodada) apura o resultado.

### Estatísticas
Partidas concluídas, vitórias (1º lugar na classificação final), vezes como Presidente/Último, rodadas jogadas, sequência atual e melhor sequência de vitórias, e histórico das últimas 30 partidas. Cada rodada e cada partida é registrada uma única vez, identificada por `idDaPartida:rodada`, por isso recarregar a página não conta a mesma vitória duas vezes. Partidas abandonadas não contam como derrota.

## Inteligência artificial
`public/js/ai.js` recebe **somente** `getView(estado, lugar)`: a própria mão e as informações públicas (mesa, cartas já jogadas, passes, quantidade de cartas de cada um, papéis). O mesmo código roda no navegador (solo) e no servidor (salas).
- **Fácil**: joga as cartas mais baixas, às vezes faz jogadas aleatórias e às vezes passa sem motivo.
- **Normal**: abre com o grupo mais fraco, evita desfazer pares e guarda A/2.
- **Difícil**: conta as cartas que ainda não apareceram para saber quais jogadas são imbatíveis, planeja como terminar a mão, reage quando um adversário está perto de terminar, decide quando vale fazer revolução e entrega nas trocas as cartas soltas mais fracas.

## Multiplayer: protocolo e políticas
- O servidor (`server/rooms.js`) é a autoridade: embaralha com `crypto`, valida cada ação com o mesmo motor de regras e envia a cada cliente apenas a própria visão.
- Cada ação leva um identificador (`aid`) e o número do último evento visto (`seq`). Ações repetidas são ignoradas, e ações enviadas fora da vez ou com a mesa desatualizada são recusadas com uma explicação.
- **Reconexão**: um token secreto, guardado no aparelho, devolve o jogador ao mesmo lugar. Não cria jogador duplicado, e a conexão antiga é encerrada.
- **Desconexão**: há 20 s de tolerância. Depois disso, o computador joga no lugar da pessoa até ela voltar, e o lugar continua reservado. Se a pessoa não agir em 60 s na sua vez, o computador faz aquela jogada. Na sala de espera, a vaga é liberada após 60 s desconectado. Se o criador sair, outra pessoa vira criadora. Sem ninguém conectado, a partida fica pausada, e a sala é apagada após 10 min.
- A próxima rodada começa quando o criador toca em “Próxima rodada”, ou sozinha depois de 20 s.

## Estrutura
```
public/              app (PWA) — pode ser hospedado sozinho
  index.html         telas + símbolos SVG
  css/style.css      visual (mesa de feltro, áreas seguras, retrato/paisagem)
  js/engine.js       regras (puro, compartilhado com o servidor)
  js/ai.js           adversários virtuais
  js/app.js          interface, controlador solo e cliente das salas
  js/net.js          WebSocket com reconexão
  js/storage.js      localStorage com proteção a erros
  js/stats.js        estatísticas idempotentes
  js/audio.js        sons sintetizados (Web Audio)
  js/avatars.js      avatares SVG
  js/cards.js        desenho das cartas
  sw.js              service worker (cache offline)
  manifest.webmanifest, icons/
server/              servidor Node (HTTP + WebSocket)
tests/               testes de regras, IA, servidor e navegador
scripts/             geração de ícones
```

## Testes
```bash
npm test             # regras, IA (192 partidas simuladas + 120 mistas) e multiplayer com 2 clientes
npm run test:e2e     # navegador: partida completa pela interface, layouts de iPhone, offline, 2 navegadores
```
Os testes de navegador usam o Chromium do Playwright e gravam capturas de tela em `test-output/`.

## Outro projeto neste repositório

**Jurídico Fácil** (gestão de escritório de advocacia, PWA + servidor Node) fica na pasta [`juridico-facil/`](juridico-facil/README.md).
