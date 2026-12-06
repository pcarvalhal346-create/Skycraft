# Skycraft: Crônicas de Hearthvale

Um sandbox voxel de RPG de fantasia medieval nórdica, feito em **three.js** e rodando direto no navegador, sem etapa de build. O jogo é original e inspirado nos gêneros sandbox de blocos e RPG nórdico de mundo aberto. Texturas, modelos, sons, música, nomes e história são gerados por código ou foram criados para este projeto.

## Como jogar

O jogo usa módulos ES, então precisa de um servidor HTTP local:

```bash
python3 -m http.server 8000
# abra http://localhost:8000/index.html
```

No menu, escolha **Novo mundo** (você pode informar uma semente) ou **Continuar**. O jogo salva no `localStorage` do navegador, ao dormir e pelo menu de pausa.

## Controles

| Tecla | Ação |
|---|---|
| WASD | Mover. W duas vezes ou Ctrl corre |
| Espaço / Shift | Pular ou nadar / agachar (furtividade, não cai da borda) |
| Botão esquerdo | Atacar ou minerar (segure). Ataques carregados causam mais dano |
| Botão direito | Colocar bloco, usar estação, comer ou beber, bloquear com arma, puxar o arco, falar com NPC |
| 1–9 / roda | Barra rápida |
| F (segure) / R | Conjurar magia / trocar magia |
| G | Rugido Ancestral (Palavra de Poder, aprendida em monólitos) |
| E / K / J / M | Inventário e fabricação 2x2 / habilidades e talentos / diário / mapa |
| Q | Soltar item (Ctrl+Q solta a pilha) |
| F3 / Esc | Depuração / pausa e configurações |

No inventário funcionam clique, clique direito (metade ou 1 item) e Shift+clique (mover rápido).

## Recursos

- **Mundo procedural infinito** em chunks de 16×16×128, gerado por ruído Simplex com semente:
  - Continentes, montanhas com cristas, cavernas "espaguete" e "queijo", veios de minério, lava e aquíferos.
  - 9 biomas: Oceano, Praia, Prados, Floresta, Taiga de Pinheiros, Tundra, Picos Nevados, Pântano Sombrio e Terras de Cinza.
- **Iluminação voxel** com luz do céu e de blocos (propagação BFS), iluminação suave com oclusão de ambiente, tocha na mão como luz dinâmica e névoa.
- **Ciclo de dia e noite** de 20 minutos reais, com sol, lua, estrelas, nuvens e aurora boreal nos biomas frios. Dormir na cama pula a noite.
- **Mineração e construção livres:**
  - Tempo de quebra depende da dureza do bloco e da ferramenta.
  - Ferramentas têm níveis: madeira, pedra, ferro, aço, oricalco e dracônico.
  - Mais de 60 blocos.
- **Fabricação:**
  - Grade 2x2 e 3x3 com receitas no formato clássico.
  - Fundição (lingotes), Forja (armas e armaduras), Bigorna (temperar qualidade), Encantamento (gemas de alma), Alquimia (poções) e Fogueira (culinária).
- **Progressão sem classes:**
  - 15 habilidades evoluem com o uso (Armas Brancas, Arquearia, Bloqueio, Armadura, Destruição, Restauração, Conjuração, Alteração, Mineração, Ferraria, Alquimia, Encantamento, Furtividade, Construção, Sobrevivência).
  - Cada nível de habilidade dá XP de personagem.
  - A cada nível de personagem você escolhe +10 em Vida, Magia ou Vigor e ganha pontos de talento (45 talentos).
- **Magia:** Chamas, Cura, Bola de Fogo, Estilhaço de Gelo, Relâmpago, Cura Rápida, Égide, Luz Mágica e Lobo Espectral, aprendidas em tomos.
- **Equipamentos com raridade:**
  - 5 raridades: Comum, Incomum, Raro, Épico e Lendário.
  - Qualidade, nomes gerados e encantamentos aleatórios (fogo, gelo, choque, dreno, crítico, vida, regeneração, mineração etc.).
- **Combate em tempo real:**
  - Ataques com recarga, bloqueio, arcos com flechas, projéteis mágicos, repulsão e golpes furtivos.
- **Inimigos e criaturas:**
  - Lobos, alces, draugr, esqueletos, bandidos e magos bandidos, aranhas, trolls e cria-de-cinzas.
  - O nível dos inimigos aumenta com a distância da vila.
- **Masmorras (Túmulos):**
  - Geradas proceduralmente, com corredores, salas, baús de saque, teias, ossadas e um monólito.
  - Uma sala de chefe com o **Senhor dos Draugr**.
- **Chefes:** Senhor dos Draugr, Rei Troll e o Dragão Ancião (voa em círculos, sopra fogo e pousa).
- **Missões:**
  - Uma cadeia principal de 8 etapas.
  - Missões secundárias e contratos de caça gerados para os NPCs (Ancião, Ferreira e Alquimista), com ouro, itens e XP.
- **Construções com função:** estações, cama, estantes e santuários colocados pelo jogador formam um **Lar**.
  - O conforto do Lar dá bônus de descanso (regeneração, XP).
  - Aumenta a chance de qualidade superior ao forjar.
  - As estantes fortalecem encantamentos.
  - Os santuários dão bênçãos.
- **Interface:** bússola com marcadores, barras de Vida, Magia e Vigor, rastreador de missão, mapa do mundo explorado, diário, loja e tela de morte. Áudio e música são sintetizados com WebAudio.

## Estrutura

```
index.html, style.css      interface
vendor/three.module.min.js three.js r170 (licença MIT em vendor/THREE_LICENSE)
src/main.js                laço principal, renderizador, entrada, salvar e carregar
src/worldgen.js            geração de terreno, biomas, cavernas, árvores, vila e masmorras
src/world.js               chunks, iluminação, malhas e raycast de blocos
src/blocks.js / items.js   blocos, texturas procedurais, itens, raridades, encantamentos, magias
src/player.js              jogador, mineração, combate, magia e item na mão
src/entities.js            criaturas, IA, chefes, projéteis, partículas
src/rpg.js                 habilidades, talentos, níveis, lar, missões
src/crafting.js            receitas
src/ui.js                  HUD e telas
src/sky.js / audio.js      céu, dia e noite, áudio
```

## Referências usadas para fidelidade de mecânicas

- Fórmula de tempo de quebra de blocos (dureza × 1,5 ou 5 ÷ velocidade da ferramenta): [Minecraft Wiki – Breaking](https://breezewiki.discard.no/minecraft/wiki/Breaking), [Mining speed calculator](https://www.minecraftmaps.com/tools/mining-speed-calculator)
- Ciclo de dia de 20 minutos (24000 ticks): [Minecraft Wiki – Daylight cycle](https://minecraft.fandom.com/wiki/Daylight_cycle), [CurseForge – How long is a day](https://blog.curseforge.com/how-long-is-a-day-in-minecraft/)
- Progressão por uso de habilidades, XP de personagem igual ao novo nível da habilidade e custo de nível (L+3)×25: [UESP – Skyrim: Leveling](https://en.uesp.net/wiki/Skyrim:Leveling)
