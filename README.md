# Secret Hitler Online (CZ/EN)

Fan-made online adaptation of Secret Hitler with two rule sets:

1. **Classic** – the official base rules, 5–10 players.
2. **Expansion** – the *Rote Kapelle* expansion (Liberals, Fascists, Communists, Anarchist, Capitalist and special roles), 6–20 players.

You can play on personal devices, where every player sees the board on their phone, or on a shared screen, where a TV shows the board and players do their secret actions on their phones. The server holds all game state, and each client only receives what its player may see.

## Run

Requires Node.js 18 or newer and has no dependencies.

```bash
npm start            # http://localhost:3000  (PORT=xxxx to change)
npm test             # deterministic rule checks
npm run simulate     # 5 000 bot games (balance report)
npm run simulate:stress   # 10 000 random-move games (dead-lock / invariant check)
```

**Render:** New → Web Service → connect the repo. Build command: `npm install` (or empty). Start command: `npm start`.

## Files

| file | purpose |
|---|---|
| `server.js` | HTTP + Server-Sent Events, rooms |
| `engine.js` | all game rules (no HTTP), used by the server and the tests |
| `app.js`, `i18n.js`, `qr.js`, `index.html`, `style.css` | client |
| `test/verify.js` | rule tests |
| `test/simulate.js`, `test/bots.js` | bot simulations |

## Classic rules

The classic mode implements the official base rules:

- **Role table:** 5–10 players.
- **Deck:** 6 Liberal and 11 Fascist policies.
- **Fascist boards:** separate boards for 5–6, 7–8 and 9–10 players.
- **Elections:** term limits, with the 5-alive-players exception.
- **Election tracker and chaos:** chaos enacts the top policy without granting a power.
- **Veto:** available after 5 Fascist policies.
- **Hitler:** knows the Fascists only in 5–6 player games.

## Expansion rules and decisions taken where the source text is open

- **Roles:** follow the table in the expansion document. The Fascist board has 6 slots for 6–8 players and 7 slots for 9+.
- **Balance changes (v4.1, based on the simulation):**
  - Deck: one Liberal policy fewer (6–8 players: 9 F / 5 L / 7 K; 9–15: 10 F / 5 L / 7 K; 16–20: 9 F / 4 L / 6 K / 4 A).
  - Hitler elected Chancellor wins already after the **2nd** Fascist policy.
  - The Anarchist also wins together with whichever team wins once **3** Anarchist policies were elected. He still wins alone if an Anarchist policy is enacted in chaos.
- **Kitten:** the two players learn only that the Kitten looked at them, not who the Kitten is.
- **Party cards:**
  - Anarchist: can show any party when investigated.
  - Capitalist: shows Liberal or Fascist.
  - Investigated player: always hands over the card themselves, so a choice does not reveal the role.
- **Anarchist policy:** the Chancellor (or the President for Liberal power 2) chooses the board, and the slot's power triggers. The President may then use **Roshambo**, which swaps the seats of two players and so changes the presidential rotation, or a **fist fight**. In a fist fight a tie means nobody dies.
- **Communists:**
  - Communists see each other as "Communist" but not their exact role.
  - A converted player learns who the Communists are, and the Communists learn about them.
  - A converted Fascist becomes **Rote Kapelle**: they learn the Communists, but only the Handler knows who they are.
  - Converting Hitler, the Monarchist (Dictator) or the Capitalist looks successful to the Communists, but nothing changes, the power is spent and the target learns of the attempt.
- **Dictator:** after Hitler's death the Monarchist becomes the public Dictator.
  - He can never be in government; his presidency is skipped and he cannot be Chancellor.
  - A Liberal policy is enacted automatically.
  - Rote Kapelle dies.
  - If the Dictator dies, the Liberals and Communists win.
- **Grandma:** protected every time and picks who dies instead.
- **Smuggler:** may kill once per game.
- **Kitten:** asks about two players at the start and compares their real teams.
- **Liberal power 3:** if the player refuses, they are marked and die with the next Fascist policy.
- **Emergency powers (14+ players):** 1+1 for every player above 13. The sitting President uses Article 48 and the sitting Chancellor uses the Enabling Act, both during their term.

## Balance (bot simulation)

`npm run simulate` plays 5 000 games with team-aware heuristic bots. The bots are calibrated so that the classic game, which is considered roughly balanced, comes out about 50:50. The expansion figures are therefore meaningful *relative to the base game*, not as an absolute truth.

`engine.js` contains two test-only hooks (`room.variant.deck` and `room.variant.boards`) used by `test/simulate.js` to try rule variants (`VARIANT=lib6|libMinus1|fasPlus1|fas6|libMinus1hz2|combo`). They are never used by the server.

## License

Secret Hitler is licensed under CC BY-NC-SA 4.0. This fan project keeps the non-commercial share-alike terms and is not an official product.
