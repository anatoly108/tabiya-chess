# Taking part

Thank you for looking in here. Tabiya is made for people who are learning chess, and everybody who learns, teaches or
programs can make it better.

## Something is wrong, or missing

[Open an issue](https://github.com/anatoly108/tabiya-chess/issues). For a mistake it helps to know what you did, what you
saw and what you expected; for a mistake in chess (a wrong verdict, an explanation that is not true), the position as FEN or
the game as PGN, and the move. Leave out what is private, such as names in games you would rather keep to yourself.

## A change of your own

```sh
git clone https://github.com/anatoly108/tabiya-chess.git
cd tabiya-chess
npm install
npm run dev
```

If you use Tabiya yourself, keep your own games out of the way while you try something:
`PORT=4700 TABIYA_DATA_DIR=/tmp/tabiya TABIYA_PHONE_NAME=localhost npm run dev`.

Before you send a pull request:

```sh
npm run typecheck
npm test
npm run test:e2e     # needs Google Chrome
```

[AGENTS.md](AGENTS.md) says where things are and how the code is written. It holds for people as well.

Small changes can come right away. For something bigger, open an issue first, so that no work is wasted.

Tabiya is under the [GPL, version 3 or later](LICENSE), and so is what you add to it. Pictures, texts and data from elsewhere
need a licence that allows that, and a line in the credits.
